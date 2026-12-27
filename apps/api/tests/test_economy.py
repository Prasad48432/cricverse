import os
from base64 import urlsafe_b64encode
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from cricverse.data.catalog import load_catalog
from cricverse.draft_catalog import DraftCatalog
from cricverse.economy_api import PRODUCTS, Product
from cricverse.main import create_app
from cricverse.online_api import router as online_router
from cricverse.online_store import OnlineStore


@pytest.fixture
def economy_db():
    dsn = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("This test needs the migrated database")
    return dsn


def register(client):
    profile = client.post("/v1/accounts", json={
        "name": "Economy test", "email": f"{uuid4().hex}@example.test", "password": "Test credentials only",
    })
    assert profile.status_code == 201
    data = profile.json()
    return data["id"], {"Authorization": f"Bearer {data['token']}"}


@pytest.mark.postgres
def test_purchase_grants_exchange_and_refund_are_transactional(economy_db, monkeypatch):
    monkeypatch.setenv("CRICVERSE_REVENUECAT_AUTH", "Bearer local-fixture")
    monkeypatch.setenv("CRICVERSE_REVENUECAT_APPS", "APP_STORE:app_test")
    monkeypatch.setenv("CRICVERSE_REVENUECAT_ENVIRONMENT", "SANDBOX")
    webhook = {"Authorization": "Bearer local-fixture"}
    with TestClient(create_app(online_dsn=economy_db)) as client:
        guest, headers = register(client)
        offers = {item["id"]: item for item in client.get("/v1/economy/catalog", headers=headers).json()["products"]}
        assert offers["cricverse_starter"]["coins"] == 2000
        assert offers["cricverse_draft_bundle"]["powers"] == dict.fromkeys(("reroll", "double", "prime", "swap"), 1)
        event = {"type": "NON_RENEWING_PURCHASE", "store": "APP_STORE", "app_id": "app_test",
                 "environment": "SANDBOX", "app_user_id": guest, "product_id": "cricverse_starter",
                 "transaction_id": uuid4().hex}
        endpoint = "/v1/economy/revenuecat"
        assert client.post(endpoint, json={"event": event}).status_code == 401
        ignored = {**event, "environment": "PRODUCTION"}
        assert client.post(endpoint, headers=webhook, json={"event": ignored}).json() == {"accepted": False}
        for _ in range(2):
            assert client.post(endpoint, headers=webhook, json={"event": event}).json() == {"accepted": True}
        assert client.get("/v1/guests/wallet", headers=headers).json() == {"coins": 0, "xp": 0, "shop_coins": 2000}
        assert set(client.get("/v1/inventory", headers=headers).json()["quantities"].values()) == {3}
        exchange = {"action_id": str(uuid4()), "power": "reroll"}
        url = "/v1/economy/exchange"
        first = client.post(url, headers=headers, json=exchange).json()
        assert first["wallet"]["shop_coins"] == 1850 and first["quantities"]["reroll"] == 4
        assert client.post(url, headers=headers, json=exchange).json() == first
        assert client.post(url, headers=headers, json={**exchange, "power": "swap"}).status_code == 409
        monkeypatch.setitem(PRODUCTS, "cricverse_starter", Product("Updated test contents", 50, {"swap": 5}))
        for _ in range(2):
            assert client.post(endpoint, headers=webhook, json={"event": {**event, "type": "CANCELLATION"}}).status_code == 200
        assert client.get("/v1/guests/wallet", headers=headers).json()["shop_coins"] == 0
        assert client.post(url, headers=headers, json={**exchange, "action_id": str(uuid4())}).status_code == 409
        # A late purchase webhook cannot recreate a refunded grant.
        assert client.post(endpoint, headers=webhook, json={"event": event}).status_code == 200
        assert client.get("/v1/inventory", headers=headers).json()["quantities"] == {
            "reroll": 2, "double": 1, "prime": 1, "swap": 1,
        }


@pytest.mark.postgres
def test_signed_rewarded_video_credits_only_one_claim(economy_db, monkeypatch):
    monkeypatch.setenv("CRICVERSE_ADMOB_ANDROID_HOME", "ca-app-pub-123/456")
    key = ec.generate_private_key(ec.SECP256R1())
    monkeypatch.setattr("cricverse.economy_api.admob_keys", lambda _: {"42": key.public_key()})
    with TestClient(create_app(online_dsn=economy_db)) as client:
        guest, headers = register(client)
        _, unauthorized = register(client)
        url = "/v1/economy/ads/claims"
        body = {"placement": "home", "platform": "android"}
        assert client.post(url, headers=headers, json={**body, "placement": "post_match", "match_id": "made-up"}).status_code == 503
        monkeypatch.setenv("CRICVERSE_ADMOB_ANDROID_POST_MATCH", "ca-app-pub-123/789")
        assert client.post(url, headers=headers, json={**body, "placement": "post_match", "match_id": "made-up"}).status_code == 404
        first = client.post(url, headers=headers, json=body)
        assert first.status_code == 200
        claim = first.json()["id"]
        assert client.post(url, headers=headers, json=body).status_code == 429
        assert client.get(f"{url}/{claim}", headers=unauthorized).status_code == 404
        query = f"ad_unit=456&custom_data={claim}&transaction_id={uuid4().hex}&user_id={claim}"
        encoded = urlsafe_b64encode(key.sign(query.encode(), ec.ECDSA(hashes.SHA256()))).decode().rstrip("=")
        suffix = f"&signature={encoded}&key_id=42"
        callback = "/v1/economy/ads/admob?"
        assert client.get(callback + query.replace("456", "457", 1) + suffix).status_code == 401
        for _ in range(2):
            assert client.get(callback + query + suffix).json() == {"accepted": True}
        assert client.get(f"{url}/{claim}", headers=headers).json() == {"credited": True, "coins": 25}
        assert client.get("/v1/guests/wallet", headers=headers).json() == {"coins": 0, "xp": 0, "shop_coins": 25}
        match = str(uuid4())
        with OnlineStore(economy_db, {}).connect() as db:
            db.execute("INSERT INTO account_drafts(id,guest_id,state,coins,xp) VALUES (%s,%s,'{\"result\":{}}',0,0)",
                       (match, guest))
        post_match = {**body, "placement": "post_match", "match_id": match}
        second = client.post(url, headers=headers, json=post_match)
        assert second.status_code == 200
        claim = second.json()["id"]
        query = f"ad_unit=789&custom_data={claim}&transaction_id={uuid4().hex}&user_id={claim}"
        signature = urlsafe_b64encode(key.sign(query.encode(), ec.ECDSA(hashes.SHA256()))).decode().rstrip("=")
        assert client.get(f"{callback}{query}&signature={signature}&key_id=42").json() == {"accepted": True}
        assert client.post(url, headers=headers, json=post_match).status_code == 409
        assert client.get(f"{url}/{claim}", headers=headers).json() == {"credited": True, "coins": 50}
        assert client.get("/v1/guests/wallet", headers=headers).json()["shop_coins"] == 75


@pytest.mark.postgres
@pytest.mark.parametrize(("stake", "result"), [(100, "surrender"), (250, "tie"), (500, "win")])
def test_online_coin_entry_settles_once_with_the_same_two_seat_result(economy_db, stake, result):
    data = Path(os.getenv("CRICVERSE_TEST_DRAFT_DATA", "data")) / "ipl.json"
    if not data.is_file():
        pytest.skip("This test needs an IPL catalog")
    store = OnlineStore(economy_db, {"ipl": DraftCatalog(load_catalog(data))})
    tokens = [store.guest(name)["token"] for name in ("Home", "Away")]
    a, b = map(store.identity, tokens)
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None, "stake": stake}
    room = store.create(a, uuid4(), options)["room_id"]
    store.join(b, uuid4(), store.read(room, a)[1]["code"])
    with store.connect() as db:
        for guest in (a, b):
            store.coin_entry(db, guest, "shop_purchase", uuid4(), 2000)
    with pytest.raises(HTTPException) as insufficient:
        store.command(room, a, uuid4(), {"kind": "ready", "version": 1, "ready": True})
    assert insufficient.value.status_code == 409
    with store.connect() as db:
        for guest in (a, b):
            db.execute("INSERT INTO account_drafts (id,guest_id,state,coins,xp) VALUES (%s,%s,'{}',%s,0)",
                       (str(uuid4()), guest, stake))
            for power in ("double", "prime", "reroll", "swap"):
                store.change_power(db, guest, power, -1, "refund", uuid4())
    for guest in (a, b):
        state = store.read(room, guest, heartbeat=True)[1]
        store.command(room, guest, uuid4(), {"kind": "ready", "version": state["version"], "ready": True})
    version = store.read(room, a)[1]["version"]
    start = {"kind": "start", "version": version}
    action_id = uuid4()
    with ThreadPoolExecutor(max_workers=2) as workers:
        first, retry = workers.map(lambda _: store.command(room, a, action_id, start), range(2))
    assert first == retry
    own, rival = [store.read(room, guest)[1] for guest in (a, b)]
    assert own["seat"] == 0 and rival["seat"] == 1
    assert set(own["draft"]["inventory"].values()) == set(rival["draft"]["inventory"].values()) == {1}
    assert [store.wallet(guest)["coins"] for guest in (a, b)] == [0, 0]
    if result == "surrender":
        action_id = uuid4()
        surrender = {"kind": "surrender", "version": rival["version"]}
        assert store.command(room, b, action_id, surrender) == store.command(room, b, action_id, surrender)
        assert store.read(room, a)[1]["ending"] == store.read(room, b)[1]["ending"]
    else:
        draft = own["draft"]
        name, opponent = draft["names"]
        payload = {"id": draft["id"], "match": {"winner": name if result == "win" else None},
                   "rewards": [{"team": team, "coins": 40, "xp": 100} for team in (name, opponent)]}
        with store.connect() as db:
            state = store.room_row(db, room, a, lock=True)["state"]
            store.save_room_result(db, room, payload)
            state["result"] = payload["id"]
            store.commit_room(db, room, state)
        assert [item["coins"] for item in payload["rewards"]] == ([stake, stake] if result == "tie" else [stake * 2, 0])
        assert store.read(room, a)[1]["result"] == store.read(room, b)[1]["result"] == payload
    assert [store.wallet(guest)["coins"] for guest in (a, b)] == ([stake, stake] if result == "tie" else [stake * 2, 0])
    assert store.wallet(a)["shop_coins"] == store.wallet(b)["shop_coins"] == 2000
    app = FastAPI()
    app.state.online = store
    app.include_router(online_router)
    with TestClient(app) as client:
        snapshots = []
        for token in tokens:
            with client.websocket_connect(f"/v1/live/rooms/{room}") as stream:
                stream.send_json({"token": token})
                snapshots.append(stream.receive_json()["data"])
    snapshot_a, snapshot_b = snapshots
    assert (snapshot_a["seat"], snapshot_b["seat"]) == (0, 1)
    assert snapshot_a["options"]["stake"] == stake
    assert snapshot_a["result"] == snapshot_b["result"]
    assert snapshot_a["ending"] == snapshot_b["ending"]


@pytest.mark.postgres
def test_same_match_coins_cannot_fund_two_concurrent_entries(economy_db):
    data = Path(os.getenv("CRICVERSE_TEST_DRAFT_DATA", "data")) / "ipl.json"
    if not data.is_file():
        pytest.skip("This test needs an IPL catalog")
    store = OnlineStore(economy_db, {"ipl": DraftCatalog(load_catalog(data))})
    a, b, c = [store.identity(store.guest(name)["token"]) for name in ("First", "Second", "Third")]
    with store.connect() as db:
        for guest in (a, b, c):
            db.execute("INSERT INTO account_drafts (id,guest_id,state,coins,xp) VALUES (%s,%s,'{}',100,0)",
                       (str(uuid4()), guest))
    options = {"format": "ipl", "mode": "classic", "group_size": 1, "requirements": None, "stake": 100}
    starts = []
    for host in (b, c):
        room = store.create(host, uuid4(), options)["room_id"]
        store.join(a, uuid4(), store.read(room, host)[1]["code"])
        for guest in (host, a):
            state = store.read(room, guest, heartbeat=True)[1]
            store.command(room, guest, uuid4(), {"kind": "ready", "version": state["version"], "ready": True})
        starts.append((host, room, store.read(room, host)[1]["version"]))

    def start(args):
        host, room, version = args
        try:
            store.command(room, host, uuid4(), {"kind": "start", "version": version})
        except HTTPException as error:
            return error.status_code
        return 200

    with ThreadPoolExecutor(max_workers=2) as workers:
        assert sorted(workers.map(start, starts)) == [200, 409]
    assert store.wallet(a)["coins"] == 0
    assert sorted(store.wallet(guest)["coins"] for guest in (b, c)) == [0, 100]
    for _, room, _ in starts:
        state = store.read(room, a)[1]
        if state["draft"] is not None:
            store.command(room, a, uuid4(), {"kind": "surrender", "version": state["version"]})
