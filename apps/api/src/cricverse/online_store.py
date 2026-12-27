import hashlib
import json
from base64 import b64encode
from contextlib import contextmanager
from secrets import choice, compare_digest, token_bytes, token_urlsafe
from threading import BoundedSemaphore
from time import time
from uuid import UUID, uuid4

import psycopg
from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .draft import Draft, POWERS, xi_name
from .draft_api import abandon_draft, execute_draft_action
from .draft_match import WIN_REWARD, LineupSelection, comparison, make_lineup, start_match
from .draft_round import RoundDraft
from .local_store import draft_snapshot, restore_draft

SCHEMA = "cricverse_online"
CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
PRESENCE_SECONDS = 12
LOBBY_SECONDS = 24 * 60 * 60
RECONNECT_GRACE_SECONDS = 20
PASSWORD_WORKERS = BoundedSemaphore(4)


def fail(status: int, message: str):
    raise HTTPException(status, message)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def password_digest(password: str, salt: bytes) -> bytes:
    if not PASSWORD_WORKERS.acquire(blocking=False):
        fail(503, "Sign-in is busy. Try again in a moment.")
    try:
        return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024**2)
    finally:
        PASSWORD_WORKERS.release()


def initial_state() -> dict:
    return {"ready": [False, False], "draft": None, "lineups": [None, None], "result": None}


def room_ending(row: dict) -> dict | None:
    state = row["state"]
    if state.get("ending"):
        return state["ending"]
    if state["draft"] is None and time() >= row["created_at"].timestamp() + LOBBY_SECONDS:
        return {"kind": "expired"}
    return None


class OnlineStore:
    def __init__(self, dsn: str, catalogs, *, dev_power_grants: bool = False):
        self.dsn, self.catalogs = dsn, catalogs
        self.dev_power_grants = dev_power_grants

    def connect(self):
        return psycopg.connect(self.dsn, row_factory=dict_row, connect_timeout=3,
                               options=f"-c search_path={SCHEMA},pg_catalog -c statement_timeout=15000")

    def guest(self, name: str | None, avatar: bytes | None = None) -> dict:
        token, guest_id = token_urlsafe(32), uuid4()
        name = name or f"Guest {guest_id.hex[:5].upper()}"
        with self.connect() as db:
            db.execute("INSERT INTO guests (id,token_digest,name,avatar) VALUES (%s,%s,%s,%s)",
                       (guest_id, digest(token), name, avatar))
        return {**self.profile_view(guest_id, name, avatar), "token": token}

    @staticmethod
    def profile_view(id: UUID, name: str, avatar: bytes | None, username: str | None = None, email: str | None = None) -> dict:
        return {"id": str(id), "name": name, "username": username, "email": email,
                "avatar": b64encode(avatar).decode("ascii") if avatar else None}

    def profile(self, guest: UUID) -> dict:
        with self.connect() as db:
            row = db.execute("SELECT id,name,avatar,username,email FROM guests WHERE id=%s", (guest,)).fetchone()
        return self.profile_view(**row)

    def update_profile(self, guest: UUID, name: str, avatar: bytes | None, *, change_avatar: bool) -> dict:
        with self.connect() as db:
            row = db.execute(
                """UPDATE guests SET name=%s, avatar=CASE WHEN %s THEN %s::bytea ELSE avatar END,
                          profile_version=profile_version+1
                   WHERE id=%s RETURNING id,name,avatar,username,email""", (name, change_avatar, avatar, guest),
            ).fetchone()
        return self.profile_view(**row)

    def update_email(self, guest: UUID, email: str, password: str) -> dict:
        with self.connect() as db:
            row = db.execute("SELECT password_salt,password_hash FROM guests WHERE id=%s", (guest,)).fetchone()
        if not row or row["password_hash"] is None:
            fail(403, "Finish setting up your account first")
        if not compare_digest(password_digest(password, row["password_salt"]), row["password_hash"]):
            fail(401, "Current password is incorrect")
        try:
            with self.connect() as db:
                updated = db.execute(
                    "UPDATE guests SET email=%s WHERE id=%s RETURNING id,name,avatar,username,email", (email, guest),
                ).fetchone()
        except psycopg.errors.UniqueViolation as exc:
            raise HTTPException(409, "That email is already in use") from exc
        return self.profile_view(**updated)

    def limit_auth(self, client: str) -> None:
        with self.connect() as db:
            row = db.execute(
                """INSERT INTO auth_limits (client,until,attempts) VALUES (%s, now()+interval '1 minute', 1)
                   ON CONFLICT (client) DO UPDATE SET
                       attempts=CASE WHEN auth_limits.until <= now() THEN 1 ELSE least(auth_limits.attempts+1, 25) END,
                       until=CASE WHEN auth_limits.until <= now() THEN excluded.until ELSE auth_limits.until END
                   RETURNING attempts""", (client,),
            ).fetchone()
            db.execute(
                """DELETE FROM auth_limits WHERE client IN (
                       SELECT client FROM auth_limits WHERE until < now()-interval '1 hour'
                       LIMIT 32 FOR UPDATE SKIP LOCKED
                   )""",
            )
        if row["attempts"] > 24:
            fail(429, "Too many account requests. Try again in a minute.")

    def session(self, db, row) -> dict:
        token = token_urlsafe(32)
        db.execute("DELETE FROM sessions WHERE guest_id=%s AND expires_at <= now()", (row["id"],))
        db.execute("INSERT INTO sessions (token_digest,guest_id) VALUES (%s,%s)", (digest(token), row["id"]))
        return {**self.profile_view(**row), "token": token}

    def register(self, username: str | None, password: str, name: str | None, avatar: bytes | None, *,
                 email: str | None = None, guest: UUID | None = None, drafts: tuple[Draft, ...] = ()) -> dict:
        salt = token_bytes(16)
        hashed = password_digest(password, salt)
        try:
            with self.connect() as db:
                if guest is None:
                    row = db.execute(
                        """INSERT INTO guests (id,token_digest,username,email,password_salt,password_hash,name,avatar)
                           VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id,name,avatar,username,email""",
                        (uuid4(), digest(token_urlsafe(32)), username, email, salt, hashed, name, avatar),
                    ).fetchone()
                else:
                    row = db.execute(
                        """UPDATE guests SET username=%s,email=%s,password_salt=%s,password_hash=%s
                           WHERE id=%s AND password_hash IS NULL RETURNING id,name,avatar,username,email""",
                        (username, email, salt, hashed, guest),
                    ).fetchone()
                    if row is None:
                        fail(409, "This profile already has an account")
                    for draft in drafts:
                        self.save_account_draft(db, guest, draft, create=True)
                return self.session(db, row)
        except psycopg.errors.UniqueViolation as exc:
            raise HTTPException(409, "That email is already in use" if email else "That username is already taken") from exc

    def login(self, username: str | None, password: str, *, email: str | None = None) -> dict:
        with self.connect() as db:
            row = db.execute(
                "SELECT id,password_salt,password_hash FROM guests WHERE email=%s OR username=%s", (email, username),
            ).fetchone()
        hashed = password_digest(password, row["password_salt"] if row else bytes(16))
        invalid = "Sign-in details are incorrect"
        if row is None or not compare_digest(hashed, row["password_hash"]):
            fail(401, invalid)
        with self.connect() as db:
            profile = db.execute(
                "SELECT id,name,avatar,username,email FROM guests WHERE id=%s AND (email=%s OR username=%s) FOR SHARE",
                (row["id"], email, username),
            ).fetchone()
            if profile is None:
                fail(401, invalid)
            return self.session(db, profile)

    def logout(self, token: str) -> None:
        with self.connect() as db:
            db.execute("DELETE FROM sessions WHERE token_digest=%s", (digest(token),))

    def identity(self, token: str) -> UUID:
        if not 30 <= len(token) <= 128:
            fail(401, "A valid session is required")
        with self.connect() as db:
            token_hash = digest(token)
            row = db.execute(
                """SELECT guest_id AS id FROM sessions WHERE token_digest=%s AND expires_at > now()
                   UNION ALL SELECT id FROM guests WHERE token_digest=%s AND password_hash IS NULL""",
                (token_hash, token_hash),
            ).fetchone()
        if row is None:
            fail(401, "A valid session is required")
        return row["id"]

    def wallet(self, guest: UUID) -> dict:
        with self.connect() as db:
            return self.wallet_balance(db, guest)

    @staticmethod
    def wallet_balance(db, guest: UUID) -> dict:
        return db.execute(
            """SELECT coalesce(sum(coins),0)::bigint AS coins, coalesce(sum(xp),0)::bigint AS xp,
                      greatest(0,coalesce(sum(shop_coins),0))::bigint AS shop_coins
               FROM (
                   SELECT coins,xp,0 AS shop_coins FROM rewards WHERE guest_id=%s
                   UNION ALL SELECT coins,xp,0 FROM account_drafts WHERE guest_id=%s AND coins IS NOT NULL
                   UNION ALL SELECT CASE WHEN reason='room_entry' THEN delta ELSE 0 END,0,
                                    CASE WHEN reason<>'room_entry' THEN delta ELSE 0 END
                             FROM coin_ledger WHERE guest_id=%s
               ) AS earnings""", (guest, guest, guest),
        ).fetchone()

    @staticmethod
    def lock_wallet(db, guest):
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 2))", (str(guest),))

    @staticmethod
    def coin_entry(db, guest, reason, source_id, delta):
        db.execute("INSERT INTO coin_ledger (guest_id,reason,source_id,delta) VALUES (%s,%s,%s,%s)",
                   (guest, reason, str(source_id), delta))

    def collect_entry(self, db, room, members, stake):
        for guest in sorted(member["guest_id"] for member in members):
            self.lock_wallet(db, guest)
            if self.wallet_balance(db, guest)["coins"] < stake:
                fail(409, "Both players need enough Match Coins to start.")
            self.coin_entry(db, guest, "room_entry", room, -stake)

    @staticmethod
    def balances(db, guest: UUID) -> dict[str, int]:
        rows = db.execute("SELECT power,quantity FROM power_inventory WHERE guest_id=%s", (guest,)).fetchall()
        return {power: next((row["quantity"] for row in rows if row["power"] == power), 0) for power in POWERS}

    def inventory(self, guest: UUID) -> dict:
        with self.connect() as db:
            return {"quantities": self.balances(db, guest), "can_grant": self.can_grant_power(db, guest)}

    def can_grant_power(self, db, guest: UUID, *, lock: bool = False) -> bool:
        if self.dev_power_grants:
            return True
        query = "SELECT 1 FROM power_admins WHERE guest_id=%s"
        if lock:
            query += " FOR SHARE"
        return db.execute(query, (guest,)).fetchone() is not None

    @staticmethod
    def change_power(db, guest, power, delta, reason, action_id, match_id=None):
        changed = db.execute(
            """UPDATE power_inventory SET quantity=quantity+%s,updated_at=now()
               WHERE guest_id=%s AND power=%s AND quantity+%s>=0 RETURNING quantity""",
            (delta, guest, power, delta),
        ).fetchone()
        if changed is None:
            fail(409, "That power is no longer available")
        db.execute(
            """INSERT INTO power_ledger (guest_id,power,action_id,delta,reason,match_id)
               VALUES (%s,%s,%s,%s,%s,%s)""", (guest, power, action_id, delta, reason, match_id),
        )

    def grant_power(self, guest, action_id, power, quantity):
        def authorize(db):
            if not self.can_grant_power(db, guest, lock=True):
                fail(403, "Power grants require a development administrator")

        def perform(db):
            self.change_power(db, guest, power, quantity, "development_grant", action_id)
            return {"quantities": self.balances(db, guest), "can_grant": True}

        return self.transaction(guest, action_id, "grant_power", {"power": power, "quantity": quantity}, perform,
                                authorize=authorize)

    def round_command(self, db, guest, action_id, draft, seat, command, *, equal_powers=False):
        if command.get("round") != draft.round_number or command.get("seat_revision") != draft.round_seats[seat].revision:
            fail(409, "Your round has advanced. Refresh and retry.")
        draft.inventory[seat] = dict.fromkeys(POWERS, 1) if equal_powers else self.balances(db, guest)
        used = draft.command(seat, command["action"], command["ids"], command["index"],
                             command["player_id"], command.get("prime_id"))
        for power in sorted(used) if not equal_powers else ():
            self.change_power(db, guest, power, -1, "match_consumption", action_id, draft.id)
            draft.inventory[seat][power] -= 1

    def current_draft(self, guest: UUID) -> str | None:
        with self.connect() as db:
            row = db.execute(
                """SELECT id,coins FROM account_drafts WHERE guest_id=%s
                   ORDER BY updated_at DESC LIMIT 1""", (guest,),
            ).fetchone()
        return row["id"] if row and row["coins"] is None else None

    def create_account_draft(self, guest: UUID, draft: Draft) -> None:
        with self.connect() as db:
            if isinstance(draft, RoundDraft):
                draft.inventory[0] = self.balances(db, guest)
            self.save_account_draft(db, guest, draft, create=True)

    @staticmethod
    def save_account_draft(db, guest: UUID, draft: Draft, *, create=False, activity=True) -> None:
        coins, xp = (0, 0) if draft.abandoned else (None, None)
        if draft.result:
            coins, xp = (draft.result["rewards"][0][key] for key in ("coins", "xp"))
        next_action = None
        if isinstance(draft, RoundDraft) and not draft.complete and not draft.abandoned:
            next_action = draft.deadline if draft.fulfilled(1) else min(draft.deadline, time() + 0.35)
        values = (Jsonb(draft_snapshot(draft)), coins, xp, next_action, draft.id, guest)
        if create:
            db.execute(
                """INSERT INTO account_drafts (state,coins,xp,next_action,id,guest_id,updated_at) VALUES (%s,%s,%s,%s,%s,%s,clock_timestamp())
                   ON CONFLICT (id) DO NOTHING""", values,
            )
        else:
            db.execute(
                """UPDATE account_drafts SET state=%s,coins=%s,xp=%s,next_action=%s,
                   updated_at=CASE WHEN %s THEN now() ELSE updated_at END
                   WHERE id=%s AND guest_id=%s""", (*values[:4], activity, *values[4:]),
            )

    @contextmanager
    def account_draft(self, draft_id: str, token: str | None, *, write: bool):
        with self.connect() as db:
            row = db.execute(
                "SELECT state,guest_id FROM account_drafts WHERE id=%s" + (" FOR UPDATE" if write else ""),
                (draft_id,),
            ).fetchone()
            if row is None:
                yield None
                return
            if token is None:
                fail(401, "Sign in to open this draft")
            if self.identity(token) != row["guest_id"]:
                fail(404, "This draft is unavailable to this account")
            try:
                draft = restore_draft(row["state"], self.catalogs)
            except ValueError as exc:
                fail(410, str(exc))
            if isinstance(draft, RoundDraft):
                draft.inventory[0] = self.balances(db, row["guest_id"])
            yield draft
            if write:
                self.save_account_draft(db, row["guest_id"], draft)

    def account_round_action(self, draft_id, token, action_id, command):
        with self.connect() as db:
            row = db.execute("SELECT state ? 'round_state' AS rounds FROM account_drafts WHERE id=%s", (draft_id,)).fetchone()
        if not row or not row["rounds"]:
            return None
        if token is None:
            fail(401, "Sign in to open this draft")
        guest = self.identity(token)
        if action_id is None:
            fail(422, "A draft action ID is required")
        if command["action"] in ("timeout", "cpu"):
            fail(403, "The server manages the computer and the round clock")

        def perform(db):
            row = db.execute("SELECT state FROM account_drafts WHERE id=%s AND guest_id=%s FOR UPDATE",
                             (draft_id, guest)).fetchone()
            if row is None:
                fail(404, "This draft is unavailable to this account")
            try:
                draft = restore_draft(row["state"], self.catalogs)
                if command["action"] == "abandon":
                    abandon_draft(draft)
                elif draft.abandoned:
                    fail(409, "This draft has been left")
                else:
                    self.round_command(db, guest, action_id, draft, 0, command)
                if draft.complete:
                    start_match(draft)
                self.save_account_draft(db, guest, draft)
                return jsonable_encoder(draft.public())
            except ValueError as exc:
                fail(422, str(exc))

        return self.transaction(guest, action_id, draft_id, command, perform)

    def transaction(self, guest, action_id, scope, payload, perform, *, authorize=None):
        fingerprint = digest(json.dumps([scope, payload], sort_keys=True, separators=(",", ":")))
        with self.connect() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 1))", (str(guest),))
            if authorize is not None:
                authorize(db)
            receipt = db.execute(
                "SELECT fingerprint, acknowledgement FROM receipts WHERE guest_id=%s AND action_id=%s", (guest, action_id),
            ).fetchone()
            if receipt:
                if receipt["fingerprint"] != fingerprint:
                    fail(409, "That action ID belongs to another request")
                return receipt["acknowledgement"]
            result = perform(db)
            db.execute("INSERT INTO receipts VALUES (%s,%s,%s,%s)", (guest, action_id, fingerprint, Jsonb(result)))
            return result

    def build(self, options: dict, names: tuple[str, str] | None = None) -> Draft:
        catalog = self.catalogs.get(options["format"])
        if catalog is None:
            fail(422, "This format is waiting for historical data")
        try:
            return RoundDraft(catalog, "local", options["mode"], requirements=options["requirements"],
                              group_size=options["group_size"], names=names, account_seats=(0, 1))
        except ValueError as exc:
            fail(422, str(exc))

    def new_room(self, db, options, guests):
        room = uuid4()
        while True:
            code = "".join(choice(CODE_ALPHABET) for _ in range(6))
            cursor = db.execute(
                """INSERT INTO rooms (id,code,options,state,deadline)
                   VALUES (%s,%s,%s,%s,extract(epoch from now()) + %s) ON CONFLICT (code) DO NOTHING""",
                (room, code, Jsonb(options), Jsonb(initial_state()), LOBBY_SECONDS),
            )
            if cursor.rowcount:
                break
        for seat, guest in enumerate(guests):
            db.execute("INSERT INTO seats (room_id,guest_id,seat) VALUES (%s,%s,%s)", (room, guest, seat))
        return str(room)

    def create(self, guest, action_id, options):
        def perform(db):
            self.build(options)
            return {"room_id": self.new_room(db, options, [guest])}

        return self.transaction(guest, action_id, "create", options, perform)

    def join(self, guest, action_id, code):
        def perform(db):
            room = db.execute("SELECT id,state,created_at FROM rooms WHERE code=%s FOR UPDATE", (code,)).fetchone()
            if not room:
                fail(404, "Room code not found")
            if room_ending(room):
                fail(410, "This room is closed or has ended")
            seats = self.seats(db, room["id"])
            if not any(member["guest_id"] == guest for member in seats):
                if len(seats) >= 2:
                    fail(409, "Both seats are taken")
                db.execute("INSERT INTO seats (room_id,guest_id,seat) VALUES (%s,%s,1)", (room["id"], guest))
                db.execute("UPDATE rooms SET version=version+1 WHERE id=%s", (room["id"],))
            return {"room_id": str(room["id"])}

        return self.transaction(guest, action_id, "join", {"code": code}, perform)

    def seats(self, db, room):
        return db.execute(
            """SELECT seat, guest_id, name, profile_version, coalesce(seen_at > now() - make_interval(secs => %s),false) AS connected
               FROM seats JOIN guests ON guests.id=seats.guest_id WHERE room_id=%s ORDER BY seat""",
            (PRESENCE_SECONDS, room),
        ).fetchall()

    def room_row(self, db, room, guest, lock=False):
        row = db.execute(
            """SELECT rooms.*, seats.seat FROM rooms JOIN seats ON seats.room_id=rooms.id
               WHERE rooms.id=%s AND seats.guest_id=%s""" + (" FOR UPDATE OF rooms" if lock else ""),
            (room, guest),
        ).fetchone()
        if row is None:
            fail(404, "Room not available to this guest")
        return row

    def read(self, room, guest, known=None, heartbeat=False):
        with self.connect() as db:
            if heartbeat:
                db.execute("UPDATE seats SET seen_at=now() WHERE room_id=%s AND guest_id=%s", (room, guest))
                db.commit()
            db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            # Fetch the small revision and presence signature before reading the draft or result.
            signature = db.execute(
                """SELECT rooms.version, rooms.created_at FROM rooms JOIN seats ON seats.room_id=rooms.id
                   WHERE rooms.id=%s AND seats.guest_id=%s""",
                (room, guest),
            ).fetchone()
            if signature is None:
                fail(404, "Room not available to this guest")
            members = self.seats(db, room)
            inventory = self.balances(db, guest)
            status = (signature["version"], tuple((member["profile_version"], member["connected"]) for member in members),
                      tuple(inventory.values()), time() >= signature["created_at"].timestamp() + LOBBY_SECONDS)
            if known == status:
                return status, None
            row = self.room_row(db, room, guest)
            state = row["state"]
            ending = room_ending(row)
            result = None
            draft_view = None
            if state["draft"] is not None and not ending:
                try:
                    draft = restore_draft(state["draft"], self.catalogs)
                except ValueError as exc:
                    fail(410, str(exc))
                if draft.complete and not state["result"]:
                    # Previously completed drafts could be saved while awaiting lineup submissions.
                    with self.connect() as recovery:
                        locked = self.room_row(recovery, room, guest, lock=True)
                        if locked["version"] == row["version"]:
                            self.commit_room(recovery, room, locked["state"], draft)
                    return self.read(room, guest)
                if isinstance(draft, RoundDraft):
                    draft.inventory[row["seat"]] = dict.fromkeys(POWERS, 1) if row["options"].get("stake") else inventory
                    draft_view = draft.public(seat=row["seat"])
                else:
                    draft_view = draft.public(reveal_offer=draft.turn == row["seat"])
                draft_view["finished"] = state["result"] is not None
                if state["result"]:
                    result = db.execute("SELECT payload FROM results WHERE id=%s", (state["result"],)).fetchone()["payload"]
            avatars = db.execute(
                "SELECT seat, avatar FROM seats JOIN guests ON guests.id=seats.guest_id WHERE room_id=%s", (room,),
            ).fetchall()
            photos = {row["seat"]: b64encode(row["avatar"]).decode("ascii") if row["avatar"] else None for row in avatars}
            return status, {
                "id": str(room), "code": row["code"], "options": row["options"], "version": row["version"],
                "seat": row["seat"], "members": [
                    {"seat": member["seat"], "name": member["name"], "connected": member["connected"],
                     "avatar": photos[member["seat"]]} for member in members
                ],
                "ready": state["ready"], "lineup_ready": [item is not None for item in state["lineups"]],
                "draft": draft_view, "result": result,
                "comparisons": state.get("comparisons"), "server_time": time(), "ending": ending,
                "expires_at": row["created_at"].timestamp() + LOBBY_SECONDS if state["draft"] is None and not ending else None,
            }

    def commit_room(self, db, room, state, draft=None, *, lobby_deadline=None):
        deadline = lobby_deadline
        if draft is not None:
            deadline = None if draft.complete else draft.deadline
            if draft.complete and state["result"] is None:
                self.finish_match(db, room, draft, state)
            state["draft"] = draft_snapshot(draft, include_result=False)
        return db.execute(
            "UPDATE rooms SET state=%s,deadline=%s,version=version+1 WHERE id=%s RETURNING version",
            (Jsonb(state), deadline, room),
        ).fetchone()["version"]

    def command(self, room, guest, action_id, request):
        def perform(db):
            row = self.room_row(db, room, guest, lock=True)
            state, seat, kind = row["state"], row["seat"], request["kind"]
            if room_ending(row):
                fail(410, "This room has ended")
            round_action = kind == "draft" and "round_state" in (state["draft"] or {})
            if request["version"] > row["version"] or (
                (kind == "start" or kind == "draft" and not round_action) and request["version"] != row["version"]
            ):
                fail(409, "The room has advanced. Refresh and retry.")
            if kind == "lineup" and (state["draft"] or {}).get("id") != request["draft_id"]:
                fail(409, "That action belongs to an earlier draft")
            if kind in ("leave", "close"):
                return self.exit_lobby(db, room, guest, row, kind)
            options = row["options"]
            stake = options.get("stake", 0)
            draft = restore_draft(state["draft"], self.catalogs) if state["draft"] else None
            try:
                if kind == "ready" and draft is None:
                    if request["ready"] and stake and self.wallet_balance(db, guest)["coins"] < stake:
                        fail(409, "You need more Match Coins to enter this match.")
                    state["ready"][seat] = request["ready"]
                elif kind == "start" and draft is None and seat == 0:
                    if not all(state["ready"]):
                        fail(409, "Both players must be ready")
                    members = self.seats(db, room)
                    if len(members) != 2 or not all(member["connected"] for member in members):
                        fail(409, "Both players must be connected")
                    if stake:
                        self.collect_entry(db, room, members, stake)
                    names = tuple(xi_name(member["name"]) for member in members)
                    if names[0].casefold() == names[1].casefold():
                        names = (names[0] + " · 1", names[1] + " · 2")
                    draft = self.build(options, names)
                elif kind == "surrender" and draft is not None and not draft.complete and not state["result"]:
                    return self.surrender(db, room, state, draft, seat)
                elif kind == "draft" and draft is not None:
                    action = request["command"]
                    if isinstance(draft, RoundDraft):
                        self.round_command(db, guest, action_id, draft, seat, action, equal_powers=bool(stake))
                    else:
                        if seat != draft.turn:
                            fail(403, "It is the other competitor’s turn")
                        execute_draft_action(draft, action["action"], action["ids"], action["index"],
                                             action["player_id"], action.get("prime_id"))
                elif kind == "lineup" and draft is not None and draft.complete and not state["result"] and state["lineups"][seat] is None:
                    lineup = LineupSelection.model_validate(request["lineup"])
                    make_lineup(draft.names[seat], draft.squads[seat], lineup, draft.catalog.format)
                    state["lineups"][seat] = request["lineup"]
                    if all(state["lineups"]):
                        self.finish_match(db, room, draft, state)
                else:
                    fail(422, "That action is unavailable in this stage")
            except ValueError as exc:
                fail(422, str(exc))
            version = self.commit_room(db, room, state, draft, lobby_deadline=row["created_at"].timestamp() + LOBBY_SECONDS)
            return {"room_id": str(room), "version": version}

        return self.transaction(guest, action_id, str(room), request, perform)

    def exit_lobby(self, db, room, guest, row, kind):
        state = row["state"]
        if state["draft"] is not None:
            fail(409, "The draft has already started")
        if kind == "close" and row["seat"] == 0:
            state["ending"] = {"kind": "closed"}
            db.execute("DELETE FROM queue WHERE room_id=%s", (room,))
            version = self.commit_room(db, room, state)
        elif kind == "leave" and row["seat"] == 1:
            db.execute("DELETE FROM seats WHERE room_id=%s AND guest_id=%s", (room, guest))
            db.execute("DELETE FROM queue WHERE room_id=%s AND guest_id=%s", (room, guest))
            state["ready"][1] = False
            version = self.commit_room(db, room, state, lobby_deadline=row["created_at"].timestamp() + LOBBY_SECONDS)
        else:
            fail(403, "Use the exit action for your seat")
        return {"room_id": str(room), "version": version}

    def surrender(self, db, room, state, draft, seat):
        winner = 1 - seat
        coins, xp = WIN_REWARD
        rewards = [{"team": name, "coins": coins if i == winner else 0, "xp": xp if i == winner else 0}
                   for i, name in enumerate(draft.names)]
        ending = {"id": draft.id, "kind": "surrendered", "winner": winner, "rewards": rewards}
        self.save_room_result(db, room, ending)
        state["ending"] = ending
        version = self.commit_room(db, room, state)
        return {"room_id": str(room), "version": version}

    def finish_match(self, db, room, draft, state):
        result = jsonable_encoder(start_match(draft))
        state["lineups"] = [team["lineup"] for team in result["teams"]]
        state["comparisons"] = comparison(draft)
        self.save_room_result(db, room, result)
        state["result"] = draft.id

    def save_room_result(self, db, room, result):
        options = db.execute("SELECT options FROM rooms WHERE id=%s", (room,)).fetchone()["options"]
        if "stake" in options:
            stake = options["stake"]
            winner = (result.get("winner") if result.get("kind") == "surrendered" else
                      next((i for i, reward in enumerate(result["rewards"]) if reward["team"] == result["match"]["winner"]), None))
            result["stake"] = stake
            for i, reward in enumerate(result["rewards"]):
                reward["coins"] = stake if winner is None else 2 * stake if i == winner else 0
        db.execute("INSERT INTO results VALUES (%s,%s,%s)", (result["id"], room, Jsonb(result)))
        for member, reward in zip(self.seats(db, room), result["rewards"], strict=True):
            db.execute("INSERT INTO rewards VALUES (%s,%s,%s,%s)",
                       (result["id"], member["guest_id"], reward["coins"], reward["xp"]))

    def expire_one(self):
        with self.connect() as db:
            room = db.execute(
                """SELECT id,state FROM rooms WHERE deadline <= %s ORDER BY deadline
                   LIMIT 1 FOR UPDATE SKIP LOCKED""", (time(),),
            ).fetchone()
            if room is None:
                return False
            state = room["state"]
            if state["draft"] is None:
                state["ending"] = {"kind": "expired"}
                db.execute("DELETE FROM queue WHERE room_id=%s", (room["id"],))
                self.commit_room(db, room["id"], state)
                return True
            try:
                draft = restore_draft(state["draft"], self.catalogs)
            except ValueError:
                # Preserve the snapshot until its pinned catalog returns.
                db.execute("UPDATE rooms SET deadline=%s WHERE id=%s", (time() + 60, room["id"]))
                return False
            members = self.seats(db, room["id"])
            if (isinstance(draft, RoundDraft) and state.get("reconnect_round") != draft.round_number
                    and any(member["connected"] for member in members)
                    and any(not member["connected"] and not draft.fulfilled(member["seat"]) for member in members)):
                state["reconnect_round"] = draft.round_number
                draft.deadline = time() + RECONNECT_GRACE_SECONDS
            else:
                execute_draft_action(draft, "timeout", [], None, None)
            self.commit_room(db, room["id"], state, draft)
            return True

    def advance_account_draft(self):
        with self.connect() as db:
            row = db.execute(
                """SELECT state,guest_id FROM account_drafts WHERE next_action <= %s
                   ORDER BY next_action LIMIT 1 FOR UPDATE SKIP LOCKED""", (time(),),
            ).fetchone()
            if row is None:
                return False
            try:
                draft = restore_draft(row["state"], self.catalogs)
            except ValueError:
                db.execute("UPDATE account_drafts SET next_action=%s WHERE id=%s", (time() + 60, row["state"]["id"]))
                return False
            if time() >= draft.deadline:
                execute_draft_action(draft, "timeout", [], None, None)
            elif not draft.fulfilled(1):
                draft.command(1, "cpu", [], None, None, None)
            if draft.complete:
                start_match(draft)
            self.save_account_draft(db, row["guest_id"], draft, activity=False)
            return True

    def swaps(self, room, guest, index):
        with self.connect() as db:
            row = self.room_row(db, room, guest)
            if room_ending(row):
                fail(410, "This room has ended")
            if row["state"]["draft"] is None:
                fail(422, "The draft has not started")
            try:
                draft = restore_draft(row["state"]["draft"], self.catalogs)
                if isinstance(draft, RoundDraft):
                    seat = row["seat"]
                    draft.inventory[seat] = dict.fromkeys(POWERS, 1) if row["options"].get("stake") else self.balances(db, guest)
                    if not draft.owned(seat, "swap") or draft.fulfilled(seat) or "swap" not in draft.powers[seat]:
                        fail(403, "Player Swap is unavailable this round")
                    with draft.for_seat(seat):
                        return [card.public() for card in draft.options_for_swap(index)]
                if draft.complete or row["seat"] != draft.turn or "swap" not in draft.powers[draft.turn]:
                    fail(403, "Player Swap is unavailable this turn")
                return [card.public() for card in draft.options_for_swap(index)]
            except ValueError as exc:
                fail(422, str(exc))

    def queue(self, guest, action_id, options):
        def perform(db):
            db.execute("SELECT pg_advisory_xact_lock(61743125)")
            own = db.execute(
                "SELECT room_id,state,rooms.created_at AS room_created_at FROM queue LEFT JOIN rooms ON rooms.id=queue.room_id WHERE guest_id=%s",
                (guest,),
            ).fetchone()
            if (own and own["room_id"] and own["state"]["draft"] is None
                    and not room_ending({"state": own["state"], "created_at": own["room_created_at"]})):
                return {"room_id": str(own["room_id"])}
            if options is None:
                db.execute("DELETE FROM queue WHERE guest_id=%s", (guest,))
                return {"room_id": None}
            self.build(options)
            if options.get("stake") and self.wallet_balance(db, guest)["coins"] < options["stake"]:
                fail(409, "You need more Match Coins to enter this match.")
            rival = db.execute(
                """SELECT guest_id FROM queue WHERE guest_id<>%s AND room_id IS NULL AND options=%s
                   AND seen_at>now() - interval '16 seconds' ORDER BY created_at,guest_id LIMIT 1""",
                (guest, Jsonb(options)),
            ).fetchone()
            room_id = self.new_room(db, options, [rival["guest_id"], guest]) if rival else None
            db.execute(
                """INSERT INTO queue (guest_id,options,room_id) VALUES (%s,%s,%s)
                   ON CONFLICT (guest_id) DO UPDATE SET options=excluded.options,room_id=excluded.room_id,
                   created_at=now(),seen_at=now()""", (guest, Jsonb(options), room_id),
            )
            if rival:
                db.execute("UPDATE queue SET room_id=%s WHERE guest_id=%s", (room_id, rival["guest_id"]))
            return {"room_id": room_id}

        return self.transaction(guest, action_id, "queue", options, perform)

    def queue_status(self, guest, heartbeat=False):
        with self.connect() as db:
            if heartbeat:
                db.execute("UPDATE queue SET seen_at=now() WHERE guest_id=%s AND room_id IS NULL", (guest,))
            row = db.execute("SELECT room_id FROM queue WHERE guest_id=%s", (guest,)).fetchone()
            return {"waiting": bool(row and row["room_id"] is None),
                    "room_id": str(row["room_id"]) if row and row["room_id"] else None}
