import os
from base64 import b64decode, b64encode
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from time import time
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image
from psycopg.types.json import Jsonb

from cricverse.data.catalog import load_catalog
from cricverse.draft import Draft
from cricverse.draft_catalog import DraftCatalog
from cricverse.draft_match import start_match
from cricverse.draft_round import RoundDraft
from cricverse.local_store import LocalDraftStore, draft_snapshot, restore_draft
from cricverse.main import create_app
from cricverse.online_store import LOBBY_SECONDS, OnlineStore


@pytest.mark.postgres
def test_account_profile_storage_and_owner_only_updates():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("This test needs the migrated database")
    photo = BytesIO()
    Image.new("RGB", (380, 240), "#6391C7").save(photo, "PNG")
    with TestClient(create_app(online_dsn=dsn)) as client:
        username = "player_" + uuid4().hex[:15]
        password = "Test credentials only"
        player = client.post("/v1/accounts", json={"name": "First profile", "username": username, "password": password}).json()
        rival_email = f"{uuid4().hex}@example.test"
        rival_credentials = {"name": "Independent profile", "email": rival_email.upper(), "password": password}
        rival_reply = client.post("/v1/accounts", json=rival_credentials)
        assert rival_reply.status_code == 201
        rival = rival_reply.json()
        assert rival["email"] == rival_email and rival["username"] is None
        assert client.post("/v1/accounts", json={**rival_credentials, "email": rival_email}).status_code == 409
        headers = {"Authorization": f"Bearer {player['token']}"}
        assert client.get("/v1/guests/me").status_code == 401
        assert client.put("/v1/guests/me", headers=headers, json={"name": " ", "avatar": None}).status_code == 422
        assert client.put("/v1/guests/me", headers=headers, json={"name": "Valid", "avatar": "%%%"}).status_code == 422
        saved = client.put("/v1/guests/me", headers=headers, json={
            "name": "Renamed", "avatar": b64encode(photo.getvalue()).decode("ascii"),
        }).json()
        assert saved["id"] == player["id"]
        with Image.open(BytesIO(b64decode(saved["avatar"]))) as image:
            assert image.size == (256, 256) and image.format == "JPEG"
        assert client.get("/v1/guests/me", headers={"Authorization": f"Bearer {rival['token']}"}).json()["name"] == rival["name"]
    with TestClient(create_app(online_dsn=dsn)) as restarted:
        assert restarted.get("/v1/guests/me", headers=headers).json() == saved
        renamed = restarted.put("/v1/guests/me", headers=headers, json={"name": "Second change"}).json()
        assert renamed["avatar"] == saved["avatar"]
        assert restarted.put("/v1/guests/me", headers=headers, json={"name": "Second change", "avatar": None}).json()["avatar"] is None
        assert restarted.post("/v1/sessions", json={"username": username, "password": "Incorrect password"}).status_code == 401
        login = restarted.post("/v1/sessions", json={"username": username.upper(), "password": password}).json()
        assert login["id"] == player["id"] and login["name"] == "Second change"
        other_headers = {"Authorization": f"Bearer {login['token']}"}
        email = f"{username}@example.test"
        assert restarted.put("/v1/guests/me/email", headers=other_headers, json={
            "email": email, "password": "Incorrect password",
        }).status_code == 401
        assert restarted.put("/v1/guests/me/email", headers=other_headers, json={
            "email": rival_email, "password": password,
        }).status_code == 409
        updated = restarted.put("/v1/guests/me/email", headers=other_headers, json={"email": email, "password": password})
        assert updated.status_code == 200 and updated.json()["id"] == player["id"]
        email_login = restarted.post("/v1/sessions", json={"email": f" {email.upper()} ", "password": password})
        assert email_login.status_code == 201 and email_login.json()["id"] == player["id"]
        assert restarted.delete("/v1/sessions/current", headers=headers).status_code == 204
        assert restarted.get("/v1/guests/me", headers=headers).status_code == 401
        assert restarted.get("/v1/guests/me", headers=other_headers).status_code == 200


@pytest.mark.postgres
def test_guest_upgrade_keeps_room_seat_and_imports_cpu_results(tmp_path):
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    data = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not dsn or not data:
        pytest.skip("This test needs the migrated database and IPL catalog")
    path = Path(data) / "ipl.json"
    catalog = DraftCatalog(load_catalog(path))
    online = OnlineStore(dsn, {"ipl": catalog})
    legacy = online.guest("Original cricketer")
    account_id = online.identity(legacy["token"])
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None}
    room_id = online.create(account_id, uuid4(), options)["room_id"]
    signature, lobby = online.read(room_id, account_id)
    assert lobby["members"][0]["avatar"] is None
    with BytesIO() as thumbnail:
        Image.new("RGB", (4, 4), "#6391C7").save(thumbnail, "JPEG")
        online.update_profile(account_id, legacy["name"], thumbnail.getvalue(), change_avatar=True)
    changed, refreshed = online.read(room_id, account_id, known=signature)
    assert changed != signature
    assert refreshed["version"] == lobby["version"] and refreshed["members"][0]["avatar"]
    legacy_db = tmp_path / "drafts.sqlite"
    store = LocalDraftStore(legacy_db)
    completed = Draft(catalog, "cpu", "classic", seed=128)
    while not completed.complete:
        if completed.turn == 1:
            completed.cpu_step()
        else:
            completed.spin()
            completed.pick(completed.best_picks())
    reward = start_match(completed)["rewards"][0]
    store.save(completed)
    active = Draft(catalog, "cpu", "classic", seed=129)
    active.spin()
    store.save(active)
    previous_headers = {"Authorization": f"Bearer {legacy['token']}"}
    credentials = {"email": f"{uuid4().hex}@example.test", "password": "Test credentials only"}
    with TestClient(create_app(path, Path(data), legacy_db, dsn)) as client:
        reply = client.post("/v1/accounts", headers=previous_headers, json={
            **credentials, "legacy_drafts": [completed.id, completed.id, active.id],
        })
        assert reply.status_code == 201
        account = reply.json()
        assert account["id"] == legacy["id"] and account["name"] == legacy["name"]
        headers = {"Authorization": f"Bearer {account['token']}"}
        assert client.get("/v1/guests/me", headers=previous_headers).status_code == 401
        assert client.get(f"/v1/rooms/{room_id}", headers=headers).json()["seat"] == 0
        assert client.get("/v1/drafts/current", headers=headers).json() == {"id": active.id}
        assert client.get("/v1/drafts/" + active.id).status_code == 401
        assert client.get("/v1/drafts/" + active.id, headers=headers).json()["pool"] == active.pool.public()
        assert client.get("/v1/guests/wallet", headers=headers).json() == {
            "coins": reward["coins"], "xp": reward["xp"], "shop_coins": 0,
        }
        assert client.post("/v1/accounts", headers=headers, json=credentials).status_code == 409
        new_draft = client.post("/v1/drafts", headers=headers, json={"format": "ipl", "opponent": "cpu", "mode": "classic"})
        assert new_draft.status_code == 200 and new_draft.json()["names"] == ["Original cricketer's XI", "CPU XI"]


@pytest.mark.postgres
def test_server_clock_advances_absent_seat_once():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    catalog_dir = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not dsn or not catalog_dir:
        pytest.skip("This test needs the migrated database and IPL catalog")
    catalog = DraftCatalog(load_catalog(Path(catalog_dir) / "ipl.json"))
    store = OnlineStore(dsn, {"ipl": catalog})
    a = store.identity(store.guest("Clock host")["token"])
    b = store.identity(store.guest("Clock rival")["token"])
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None}
    room = store.create(a, uuid4(), options)["room_id"]
    first = store.read(room, a)[1]
    store.join(b, uuid4(), first["code"])
    store.command(room, a, uuid4(), {"kind": "ready", "version": 1, "ready": True})
    store.command(room, b, uuid4(), {"kind": "ready", "version": 1, "ready": True})
    start = {"kind": "start", "version": 3}
    store.read(room, a, heartbeat=True)
    with pytest.raises(HTTPException, match="Both players must be connected"):
        store.command(room, a, uuid4(), start)
    for guest in (a, b):
        store.read(room, guest, heartbeat=True)
    store.command(room, a, uuid4(), start)
    expired = time() - 2
    with store.connect() as db:
        row = store.room_row(db, room, a, lock=True)
        row["state"]["draft"]["deadline"] = expired
        db.execute("UPDATE rooms SET state=%s,deadline=%s WHERE id=%s", (Jsonb(row["state"]), expired, room))
        db.execute("UPDATE seats SET seen_at=NULL WHERE room_id=%s AND guest_id=%s", (room, b))
    for _ in range(10):
        store.expire_one()
        current = store.read(room, b)[1]
        if current["version"] > row["version"]:
            break
    assert current["version"] == row["version"] + 1
    assert current["ending"] is None and current["result"] is None
    assert current["draft"]["round"] == 1
    assert current["draft"]["deadline"] > time()
    with store.connect() as db:
        row = store.room_row(db, room, a, lock=True)
        row["state"]["draft"]["deadline"] = expired
        db.execute("UPDATE rooms SET state=%s,deadline=%s WHERE id=%s", (Jsonb(row["state"]), expired, room))
        db.execute("UPDATE seats SET seen_at=now() WHERE room_id=%s AND guest_id=%s", (room, a))
    for _ in range(10):
        store.expire_one()
        current = store.read(room, b)[1]
        if current["version"] > row["version"]:
            break
    assert current["version"] == row["version"] + 1
    assert current["draft"]["turn"] == 1
    assert current["draft"]["deadline"] > expired
    assert current["draft"]["round"] == 2
    assert list(map(len, current["draft"]["squads"])) == [1, 1]
    assert store.read(room, a)[1]["draft"]["squads"] == current["draft"]["squads"]


@pytest.mark.postgres
def test_legacy_waiting_room_expires_and_rejects_reuse():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    data = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not dsn or not data:
        pytest.skip("This test needs the migrated database and IPL catalog")
    catalog = DraftCatalog(load_catalog(Path(data) / "ipl.json"))
    store = OnlineStore(dsn, {"ipl": catalog})
    host = store.identity(store.guest("Expiry host")["token"])
    rival = store.identity(store.guest("Expiry rival")["token"])
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None}
    room = store.create(host, uuid4(), options)["room_id"]
    lobby = store.read(room, host)[1]
    assert lobby["expires_at"] == pytest.approx(time() + LOBBY_SECONDS, abs=5)
    with store.connect() as db:
        db.execute("UPDATE rooms SET deadline=NULL,created_at=now()-interval '25 hours' WHERE id=%s", (room,))
    assert store.read(room, host)[1]["ending"] == {"kind": "expired"}
    with pytest.raises(HTTPException) as join:
        store.join(rival, uuid4(), lobby["code"])
    assert join.value.status_code == 410
    with pytest.raises(HTTPException) as ready:
        store.command(room, host, uuid4(), {"kind": "ready", "version": 0, "ready": True})
    assert ready.value.status_code == 410


@pytest.mark.postgres
@pytest.mark.parametrize("final_action", ["pick", "timeout"])
def test_final_pick_persists_one_result_and_one_reward_per_seat(final_action):
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    catalog_dir = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not dsn or not catalog_dir:
        pytest.skip("This test needs the migrated database and IPL catalog")
    catalog = DraftCatalog(load_catalog(Path(catalog_dir) / "ipl.json"))
    store = OnlineStore(dsn, {"ipl": catalog})
    a = store.identity(store.guest("Settlement host")["token"])
    b = store.identity(store.guest("Settlement rival")["token"])
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None}
    room = store.create(a, uuid4(), options)["room_id"]
    store.join(b, uuid4(), store.read(room, a)[1]["code"])
    draft = store.build(options, ("Settlement host", "Settlement rival"))
    for turn in range(22):
        seat = turn % 2
        draft.command(seat, "spin", [], None, None, None)
        with draft.for_seat(seat):
            ids = draft.best_picks()
        if turn < 21:
            draft.command(seat, "pick", ids, None, None, None)
    if final_action == "timeout":
        draft.deadline = time() - 1
    with store.connect() as db:
        row = store.room_row(db, room, b, lock=True)
        row["state"]["draft"] = draft_snapshot(draft)
        db.execute("UPDATE rooms SET state=%s,deadline=%s WHERE id=%s", (Jsonb(row["state"]), draft.deadline, room))
    if final_action == "pick":
        request = {"kind": "draft", "version": row["version"], "command": {
            "action": "pick", "ids": ids, "index": None, "player_id": None,
            "round": 11, "seat_revision": draft.round_seats[1].revision,
        }}
        action_id = uuid4()
        receipt = store.command(room, b, action_id, request)
        assert store.command(room, b, action_id, request) == receipt
    else:
        for _ in range(20):
            if store.read(room, a)[1]["result"]:
                break
            store.expire_one()
    _, first = store.read(room, a)
    _, second = store.read(room, b)
    assert first["draft"]["complete"] and first["draft"]["finished"]
    assert first["result"]["id"] == draft.id and first["result"] == second["result"]
    assert first["lineup_ready"] == [True, True]
    assert first["version"] == row["version"] + 1
    with store.connect() as db:
        assert db.execute("SELECT count(*) AS n FROM results WHERE id=%s", (draft.id,)).fetchone()["n"] == 1
        assert db.execute("SELECT count(*) AS n FROM rewards WHERE match_id=%s", (draft.id,)).fetchone()["n"] == 2


@pytest.mark.postgres
def test_development_power_grants_are_authenticated_and_scoped_to_the_sign_in():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("This test needs the migrated database")

    with TestClient(create_app(online_dsn=dsn, dev_power_grants=True)) as dev:
        headers = []
        for name in ("Inventory owner", "Other player"):
            account = dev.post("/v1/accounts", json={
                "name": name, "email": f"{uuid4().hex}@example.test", "password": "Development test credentials",
            })
            assert account.status_code == 201
            headers.append({"Authorization": f"Bearer {account.json()['token']}"})

        path = "/v1/inventory/grants"
        command = {"action_id": str(uuid4()), "power": "prime", "quantity": 1}
        assert dev.post(path, json=command).status_code == 401
        for account_headers in headers:
            inventory = dev.get("/v1/inventory", headers=account_headers).json()
            assert inventory["can_grant"] is True
            assert inventory["quantities"]["prime"] == 1
        granted = dev.post(path, headers=headers[0], json=command)
        assert granted.status_code == 200
        assert granted.json()["quantities"]["prime"] == 2
        assert dev.post(path, headers=headers[0], json=command).json() == granted.json()
        assert dev.get("/v1/inventory", headers=headers[1]).json()["quantities"]["prime"] == 1

    with TestClient(create_app(online_dsn=dsn)) as restricted:
        inventory = restricted.get("/v1/inventory", headers=headers[0]).json()
        assert inventory["can_grant"] is False
        assert inventory["quantities"]["prime"] == 2
        assert restricted.post(path, headers=headers[0], json=command).status_code == 403


@pytest.mark.postgres
def test_inventory_grants_failures_and_concurrent_spending():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    data = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not dsn or not data:
        pytest.skip("This test needs the migrated database and IPL catalog")
    catalog = DraftCatalog(load_catalog(Path(data) / "ipl.json"))
    store = OnlineStore(dsn, {"ipl": catalog})
    account = store.guest("Inventory test")
    guest = store.identity(account["token"])
    starter = {"reroll": 1, "double": 1, "prime": 1, "swap": 1}
    assert store.inventory(guest) == {"quantities": starter, "can_grant": False}
    with pytest.raises(HTTPException) as denied:
        store.grant_power(guest, uuid4(), "reroll", 1)
    assert denied.value.status_code == 403
    with store.connect() as db:
        db.execute("INSERT INTO power_admins VALUES (%s)", (guest,))
    grant = uuid4()

    def grant_once(_):
        return store.grant_power(guest, grant, "double", 1)

    with ThreadPoolExecutor(2) as pool:
        assert list(pool.map(grant_once, range(2))) == [
            {"quantities": {**starter, "double": 2}, "can_grant": True},
        ] * 2
    with store.connect() as db:
        db.execute("DELETE FROM power_admins WHERE guest_id=%s", (guest,))
        assert db.execute(
            "SELECT delta FROM power_ledger WHERE guest_id=%s AND reason='development_grant'", (guest,),
        ).fetchall() == [{"delta": 1}]
    with pytest.raises(HTTPException) as revoked:
        store.grant_power(guest, grant, "double", 1)
    assert revoked.value.status_code == 403
    assert store.inventory(guest) == {"quantities": {**starter, "double": 2}, "can_grant": False}

    def command(draft, action, revision, receipt, ids=()):
        return store.account_round_action(draft.id, account["token"], receipt, {
            "round": 1, "seat_revision": revision, "action": action,
            "ids": list(ids), "index": None, "player_id": None, "prime_id": None,
        })

    drafts = [RoundDraft(catalog, "cpu", "classic", seed=73 + i, account_seats=(0,)) for i in range(2)]
    for draft in drafts:
        store.create_account_draft(guest, draft)
        with pytest.raises(HTTPException) as early:
            command(draft, "reroll", 0, uuid4())
        assert early.value.status_code == 422
        assert command(draft, "spin", 0, uuid4())["inventory"]["reroll"] == 1
    with store.connect() as db:
        db.execute("UPDATE account_drafts SET next_action=NULL WHERE guest_id=%s", (guest,))

    def spend(draft):
        receipt = uuid4()
        try:
            first = command(draft, "reroll", 1, receipt)
            assert command(draft, "reroll", 1, receipt) == first
            return draft.id, first["inventory"]["reroll"]
        except HTTPException as error:
            assert error.status_code in (409, 422)
            return draft.id, None

    with ThreadPoolExecutor(2) as pool:
        attempts = dict(pool.map(spend, drafts))
    assert list(attempts.values()).count(0) == 1
    assert list(attempts.values()).count(None) == 1
    restored = OnlineStore(dsn, {"ipl": catalog})
    for draft in drafts:
        with restored.account_draft(draft.id, account["token"], write=False) as snapshot:
            assert snapshot.public()["inventory"]["reroll"] == 0
            expected = 1 if attempts[draft.id] is None else 2
            assert snapshot.round_seats[0].spin_number == expected
    with store.connect() as db:
        assert db.execute(
            "SELECT count(*) AS n FROM power_ledger WHERE guest_id=%s AND reason='match_consumption'", (guest,),
        ).fetchone()["n"] == 1


@pytest.mark.postgres
def test_independent_room_commands_commit_from_the_same_snapshot():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    data = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not dsn or not data:
        pytest.skip("This test needs the migrated database and IPL catalog")
    catalog = DraftCatalog(load_catalog(Path(data) / "ipl.json"))
    store = OnlineStore(dsn, {"ipl": catalog})
    guests = [store.identity(store.guest(f"Rival {i}")["token"]) for i in range(2)]
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None}
    room = store.create(guests[0], uuid4(), options)["room_id"]
    store.join(guests[1], uuid4(), store.read(room, guests[0])[1]["code"])
    for guest in guests:
        store.command(room, guest, uuid4(), {"kind": "ready", "version": 1, "ready": True})
        store.read(room, guest, heartbeat=True)
    ack = store.command(room, guests[0], uuid4(), {"kind": "start", "version": 3})

    def play(seat, version, revision, action, ids=()):
        return store.command(room, guests[seat], uuid4(), {"kind": "draft", "version": version, "command": {
            "action": action, "round": 1, "seat_revision": revision, "ids": list(ids), "index": None, "player_id": None,
        }})

    with ThreadPoolExecutor(2) as pool:
        spins = list(pool.map(lambda seat: play(seat, ack["version"], 0, "spin"), (0, 1)))
        views = [store.read(room, guest)[1]["draft"] for guest in guests]
        assert views[0]["participants"] == views[1]["participants"]
        assert all(view["offer"] and view["pool"] == view["participants"][seat]["pool"] for seat, view in enumerate(views))
        assert views[0]["deadline"] == views[1]["deadline"]
        with store.connect() as db:
            row = store.room_row(db, room, guests[0])
            draft = restore_draft(row["state"]["draft"], store.catalogs)
        first, second = (seat.offer for seat in draft.round_seats)
        picked = next((a.id, b.id) for a in first for b in second if draft.feasible([[a], [b]]))
        version = max(receipt["version"] for receipt in spins)
        confirms = list(pool.map(lambda seat: play(seat, version, 1, "pick", [picked[seat]]), (0, 1)))
    assert sorted(receipt["version"] for receipt in confirms) == [version + 1, version + 2]
    finished_round = store.read(room, guests[1])[1]["draft"]
    assert finished_round["round"] == 2 and list(map(len, finished_round["squads"])) == [1, 1]
