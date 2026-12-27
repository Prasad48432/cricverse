import asyncio
import logging
import re
from base64 import b64decode
from binascii import Error as Base64Error
from io import BytesIO
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Body, Depends, Header, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from PIL import Image, ImageOps
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr, StringConstraints, model_validator

from .draft_api import Format
from .draft_catalog import DEFAULT_REQUIREMENTS
from .draft_match import LineupSelection
from .local_store import draft_snapshot, restore_draft
from .online_store import OnlineStore

router = APIRouter(prefix="/v1")
logger = logging.getLogger(__name__)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class GuestRequest(Strict):
    name: str | None = Field(default=None, max_length=24)
    avatar: str | None = Field(default=None, max_length=8_000_000)


class ProfileUpdate(GuestRequest):
    name: str = Field(min_length=1, max_length=24)


def normalize_email(value: str) -> str:
    local, _, domain = value.partition("@")
    atom = r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
    label = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    if len(local) > 64 or not re.fullmatch(rf"{atom}(?:\.{atom})*", local) or not re.fullmatch(rf"{label}(?:\.{label})+", domain):
        raise ValueError("Enter a valid email address")
    return value.lower()


Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254), AfterValidator(normalize_email)]
Password = Annotated[SecretStr, Field(min_length=12, max_length=128)]


class Credentials(Strict):
    email: Email | None = None
    username: str | None = Field(default=None, min_length=3, max_length=24, pattern=r"^[a-zA-Z0-9_]+$")
    password: Password

    @model_validator(mode="after")
    def one_identifier(self):
        if (self.email is None) == (self.username is None):
            raise ValueError("Enter an email address or a username")
        return self


class EmailUpdate(Strict):
    email: Email
    password: Password


class Registration(Credentials, GuestRequest):
    legacy_drafts: list[Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{24}$")]] = Field(
        default_factory=list, max_length=500,
    )


def profile_name(value: str | None, *, required: bool = False) -> str | None:
    name = value.strip() if value else None
    if required and not name:
        raise HTTPException(422, "Enter a display name")
    if name and any(ord(char) < 32 or ord(char) == 127 for char in name):
        raise HTTPException(422, "Choose a name without control characters")
    return name or None


def profile_avatar(value: str | None) -> bytes | None:
    if value is None:
        return None
    try:
        with Image.open(BytesIO(b64decode(value, validate=True)), formats=("JPEG", "PNG", "WEBP")) as image:
            if image.width * image.height > 32_000_000:
                raise ValueError("Photo dimensions are too large")
            upright = ImageOps.exif_transpose(image)
            photo = ImageOps.fit(upright.convert("RGB"), (256, 256), method=Image.Resampling.LANCZOS)
            output = BytesIO()
            photo.save(output, "JPEG", quality=86, optimize=True)
            return output.getvalue()
    except (Base64Error, ValueError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Choose a JPEG, PNG or WebP photo under 6 MB and 32 megapixels") from exc


class RoomOptions(Strict):
    format: Format
    mode: Literal["classic", "roles"]
    requirements: dict[str, int] | None = None
    group_size: Literal[1, 2] = 1
    stake: Literal[0, 100, 250, 500] = 0

    def normalized(self):
        requirements = self.requirements if self.requirements is not None else DEFAULT_REQUIREMENTS
        return {
            "format": self.format, "mode": self.mode,
            "requirements": None if self.mode == "classic" else requirements,
            "group_size": 1 if self.mode == "classic" else self.group_size,
            "stake": self.stake,
        }


class ActionID(Strict):
    action_id: UUID


class NewRoom(ActionID):
    options: RoomOptions


class JoinRoom(ActionID):
    code: str = Field(min_length=6, max_length=6, pattern="^[A-Za-z0-9]+$")


class Revision(ActionID):
    version: int = Field(ge=0)


class Ready(Revision):
    kind: Literal["ready"]
    ready: bool


class Start(Revision):
    kind: Literal["start"]


class ExitRoom(Revision):
    kind: Literal["close", "leave", "surrender"]


class GameCommand(Strict):
    action: Literal["spin", "pick", "reroll", "double", "swap", "intent", "cancel_double"]
    round: int | None = Field(default=None, ge=1, le=11)
    seat_revision: int | None = Field(default=None, ge=0)
    ids: list[str] = Field(default_factory=list, max_length=2)
    index: int | None = Field(default=None, ge=0, le=10)
    player_id: str | None = None
    prime_id: str | None = None


class Play(Revision):
    kind: Literal["draft"]
    command: GameCommand


class PowerGrant(ActionID):
    power: Literal["reroll", "double", "prime", "swap"]
    quantity: Literal[1, 5, 10]


class SubmitLineup(Revision):
    kind: Literal["lineup"]
    draft_id: str = Field(min_length=8, max_length=36)
    lineup: LineupSelection


RoomCommand = Annotated[Ready | Start | Play | SubmitLineup | ExitRoom, Body(discriminator="kind")]


def online(request: Request) -> OnlineStore:
    store = request.app.state.online
    if store is None:
        raise HTTPException(503, "Online play needs the room database")
    return store


Store = Annotated[OnlineStore, Depends(online)]


def authenticate(store: Store, authorization: Annotated[str | None, Header()] = None) -> UUID:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sign in to continue")
    return store.identity(authorization[7:])


Guest = Annotated[UUID, Depends(authenticate)]


@router.post("/accounts", status_code=201)
def create_account(command: Registration, store: Store, request: Request, response: Response,
                   authorization: Annotated[str | None, Header()] = None):
    store.limit_auth(request.client.host if request.client else "unknown")
    guest = authenticate(store, authorization) if authorization is not None else None
    drafts = []
    if guest is not None:
        profile = store.profile(guest)
        if profile["username"] or profile["email"]:
            raise HTTPException(409, "This profile already has an account")
        rooms = request.app.state.drafts
        for draft_id in dict.fromkeys(command.legacy_drafts):
            try:
                draft = rooms.get(draft_id)
            except HTTPException as exc:
                if exc.status_code in (404, 410):
                    continue
                raise
            with draft.lock:
                if draft.opponent == "cpu":
                    drafts.append(restore_draft(draft_snapshot(draft), rooms.versions))
    response.headers["Cache-Control"] = "no-store"
    return store.register(
        command.username.lower() if command.username else None, command.password.get_secret_value(),
        profile_name(command.name, required=True) if guest is None else None,
        profile_avatar(command.avatar) if guest is None else None, email=command.email, guest=guest, drafts=tuple(drafts),
    )


@router.post("/sessions", status_code=201)
def sign_in(command: Credentials, store: Store, request: Request, response: Response):
    store.limit_auth(request.client.host if request.client else "unknown")
    response.headers["Cache-Control"] = "no-store"
    return store.login(command.username.lower() if command.username else None, command.password.get_secret_value(), email=command.email)


@router.delete("/sessions/current", status_code=204)
def sign_out(store: Store, authorization: Annotated[str | None, Header()] = None):
    if authorization and authorization.startswith("Bearer "):
        store.logout(authorization[7:])


@router.get("/guests/me")
def read_profile(store: Store, guest: Guest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return store.profile(guest)


@router.put("/guests/me")
def update_profile(command: ProfileUpdate, store: Store, guest: Guest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return store.update_profile(
        guest, profile_name(command.name, required=True), profile_avatar(command.avatar),
        change_avatar="avatar" in command.model_fields_set,
    )


@router.put("/guests/me/email")
def update_email(command: EmailUpdate, store: Store, guest: Guest, request: Request, response: Response):
    store.limit_auth(request.client.host if request.client else "unknown")
    response.headers["Cache-Control"] = "no-store"
    return store.update_email(guest, command.email, command.password.get_secret_value())


@router.get("/guests/wallet")
def wallet(store: Store, guest: Guest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return store.wallet(guest)


@router.get("/inventory")
def inventory(store: Store, guest: Guest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return store.inventory(guest)


@router.post("/inventory/grants")
def grant_power(command: PowerGrant, store: Store, guest: Guest):
    return store.grant_power(guest, command.action_id, command.power, command.quantity)


@router.post("/rooms")
def create_room(command: NewRoom, store: Store, guest: Guest):
    return store.create(guest, command.action_id, command.options.normalized())


@router.post("/rooms/join")
def join_room(command: JoinRoom, store: Store, guest: Guest):
    return store.join(guest, command.action_id, command.code.upper())


@router.get("/rooms/{room}")
def read_room(room: UUID, store: Store, guest: Guest):
    return store.read(room, guest)[1]


@router.post("/rooms/{room}/actions")
def room_action(room: UUID, command: RoomCommand, store: Store, guest: Guest):
    payload = command.model_dump(mode="json", exclude={"action_id"})
    if isinstance(command, Play) and command.command.prime_id is None:
        # Older action receipts fingerprinted the same command without this optional field.
        payload["command"].pop("prime_id")
    return store.command(room, guest, command.action_id, payload)


@router.get("/rooms/{room}/swap/{index}")
def swap(room: UUID, index: int, store: Store, guest: Guest):
    if not 0 <= index <= 10:
        raise HTTPException(422, "Choose a player from the active squad")
    return store.swaps(room, guest, index)


@router.post("/matchmaking")
def queue(command: NewRoom, store: Store, guest: Guest):
    return store.queue(guest, command.action_id, command.options.normalized())


@router.post("/matchmaking/cancel")
def cancel(command: ActionID, store: Store, guest: Guest):
    return store.queue(guest, command.action_id, None)


async def stream(socket: WebSocket, room: UUID | None):
    await socket.accept()
    store: OnlineStore | None = socket.app.state.online
    if store is None:
        await socket.close(code=1013)
        return
    try:
        message = await asyncio.wait_for(socket.receive_json(), timeout=6)
        token = message.get("token") if isinstance(message, dict) else None
        if not isinstance(token, str):
            await socket.close(code=4401)
            return
        guest = await asyncio.to_thread(store.identity, token)
        known, last_seen = None, float("-inf")
        while True:
            heartbeat = monotonic() - last_seen >= 4
            if heartbeat and known is not None:
                await asyncio.to_thread(store.identity, token)
            if room is not None:
                known, snapshot = await asyncio.to_thread(store.read, room, guest, known, heartbeat)
            else:
                status = await asyncio.to_thread(store.queue_status, guest, heartbeat)
                snapshot = status if status != known else None
                known = status
            if snapshot is not None:
                await socket.send_json({"type": "snapshot", "data": snapshot})
            elif heartbeat:
                await socket.send_json({"type": "heartbeat"})
            if heartbeat:
                last_seen = monotonic()
            try:
                await asyncio.wait_for(socket.receive_text(), timeout=0.55)
            except TimeoutError:
                continue
    except WebSocketDisconnect:
        return
    except (TimeoutError, ValueError):
        await socket.close(code=4401)
    except HTTPException as exc:
        await socket.close(code=4401 if exc.status_code == 401 else 4404)
    except psycopg.Error:
        logger.exception("Room stream unavailable")
        await socket.close(code=1013)


@router.websocket("/live/rooms/{room}")
async def room_stream(socket: WebSocket, room: UUID):
    await stream(socket, room)


@router.websocket("/live/matchmaking")
async def queue_stream(socket: WebSocket):
    await stream(socket, None)


async def turn_clock(store: OnlineStore):
    while True:
        try:
            expired = await asyncio.to_thread(store.expire_one)
            advanced = await asyncio.to_thread(store.advance_account_draft)
            await asyncio.sleep(0 if expired or advanced else 0.45)
        except (psycopg.Error, ValueError):
            logger.exception("Room clock could not advance")
            await asyncio.sleep(3)
