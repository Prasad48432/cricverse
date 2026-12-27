from collections import OrderedDict
from contextlib import contextmanager
from threading import RLock
from time import time
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from .draft import Draft, xi_name
from .draft_catalog import DraftCatalog
from .draft_match import LineupSelection, comparison, start_match
from .draft_round import RoundDraft
from .local_store import LocalDraftStore, apply_snapshot, draft_snapshot

Format = Literal["test", "odi", "t20i", "ipl"]
router = APIRouter(prefix="/v1")


class DraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    format: Format
    opponent: Literal["cpu", "local"]
    mode: Literal["classic", "roles"]
    names: tuple[str, str] | None = None
    requirements: dict[str, int] | None = None
    group_size: Literal[1, 2] = 1


class DraftAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=0)
    action: Literal["spin", "pick", "cpu", "timeout", "reroll", "double", "swap", "intent", "cancel_double", "abandon"]
    action_id: UUID | None = None
    round: int | None = Field(default=None, ge=1, le=11)
    seat_revision: int | None = Field(default=None, ge=0)
    ids: list[str] = Field(default_factory=list, max_length=2)
    index: int | None = Field(default=None, ge=0, le=10)
    player_id: str | None = None
    prime_id: str | None = None


class MatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=0)
    lineups: tuple[LineupSelection, LineupSelection]


def abandon_draft(draft: Draft) -> None:
    if draft.opponent != "cpu" or draft.complete:
        raise ValueError("This draft cannot be abandoned")
    if not draft.abandoned:
        draft.abandoned = True
        draft.revision += 1


def execute_draft_action(draft: Draft, action: str, ids: list[str], index: int | None,
                         player_id: str | None, prime_id: str | None = None) -> None:
    if draft.complete:
        raise ValueError("Both XIs are complete")
    if action not in ("cpu", "timeout") and time() >= draft.deadline:
        raise ValueError("The clock has expired. Auto-pick to finish this turn.")
    if action == "spin":
        draft.spin()
    elif action == "pick":
        draft.pick(ids, prime_id)
    elif action == "timeout":
        draft.timeout()
    elif action == "cpu":
        draft.cpu_step()
    else:
        draft.power(action, index, player_id)
    draft.revision += 1


class DraftRooms:
    def __init__(self, catalogs: dict[str, DraftCatalog], storage: LocalDraftStore | None = None, versions=None):
        self.catalogs = catalogs
        self.storage = storage
        self.versions = {**catalogs, **(versions or {})}
        self.rooms: OrderedDict[str, Draft] = OrderedDict()
        self.lock = RLock()
        self.supported = {}
        for ident, catalog in catalogs.items():
            modes = []
            for mode in ("classic", "roles"):
                try:
                    Draft(catalog, "local", mode)
                except ValueError:
                    continue
                modes.append(mode)
            self.supported[ident] = modes

    def add(self, draft: Draft) -> None:
        self.save(draft)
        with self.lock:
            self.remember(draft)

    def remember(self, draft: Draft) -> None:
        self.rooms[draft.id] = draft
        if len(self.rooms) > 512:
            self.rooms.popitem(last=False)

    def save(self, draft: Draft) -> None:
        if self.storage is not None:
            self.storage.save(draft)

    def get(self, room_id: str) -> Draft:
        with self.lock:
            draft = self.rooms.get(room_id)
            if draft is None and self.storage is not None:
                try:
                    draft = self.storage.load(room_id, self.versions)
                except ValueError as exc:
                    raise HTTPException(410, str(exc)) from exc
                if draft is not None:
                    if draft.complete and draft.result is None:
                        start_match(draft)
                        self.save(draft)
                    self.remember(draft)
            if draft is None:
                raise HTTPException(404, "This local draft is no longer available")
            self.rooms.move_to_end(room_id)
            return draft


@router.get("/formats")
def formats(request: Request) -> dict:
    rooms: DraftRooms = request.app.state.drafts
    return {"formats": {
        name: {"modes": modes, "pools": len(rooms.catalogs[name].pools)}
        for name, modes in rooms.supported.items()
    }}


@router.post("/drafts")
def new_draft(command: DraftRequest, request: Request) -> dict:
    rooms: DraftRooms = request.app.state.drafts
    catalog = rooms.catalogs.get(command.format)
    if catalog is None:
        raise HTTPException(503, "This format is waiting for historical data")
    store = request.app.state.online
    guest = None
    requested_names = tuple(name.strip() for name in command.names) if command.names else None
    if requested_names and any(not 1 <= len(name) <= 24 for name in requested_names):
        raise HTTPException(422, "Each XI name needs 1 to 24 characters")
    if store is not None and command.opponent == "cpu":
        token = bearer(request)
        if token is None:
            raise HTTPException(401, "Sign in to start a draft")
        guest = store.identity(token)
        profile = store.profile(guest)
        if not (profile["username"] or profile["email"]):
            raise HTTPException(403, "Finish setting up your account first")
        name = requested_names[0] if requested_names else xi_name(profile["name"])
        names = (name, "CPU XI" if name.casefold() != "cpu xi" else "Computer XI")
    else:
        names = requested_names
    try:
        draft_type = RoundDraft if command.opponent == "cpu" else Draft
        settings = {"account_seats": (0,)} if guest is not None else {}
        draft = draft_type(
            catalog, command.opponent, command.mode, requirements=command.requirements,
            group_size=command.group_size, names=names, **settings,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if guest is None:
        rooms.add(draft)
    else:
        store.create_account_draft(guest, draft)
    return draft.public()


def bearer(request: Request) -> str | None:
    value = request.headers.get("authorization", "")
    return value[7:] if value.startswith("Bearer ") else None


@router.get("/drafts/current")
def current_draft(request: Request) -> dict:
    store, token = request.app.state.online, bearer(request)
    if store is None or token is None:
        raise HTTPException(401, "Sign in to see your draft")
    return {"id": store.current_draft(store.identity(token))}


@contextmanager
def open_draft(request: Request, room_id: str, *, write: bool = False):
    store = request.app.state.online
    if store is not None:
        with store.account_draft(room_id, bearer(request), write=write) as draft:
            if draft is not None:
                yield draft, None
                return
    rooms: DraftRooms = request.app.state.drafts
    draft = rooms.get(room_id)
    with draft.lock:
        yield draft, rooms


@router.get("/drafts/{room_id}")
def get_draft(room_id: str, request: Request) -> dict:
    with open_draft(request, room_id) as (draft, _):
        return draft.public()


@router.post("/drafts/{room_id}/actions")
def draft_action(room_id: str, command: DraftAction, request: Request) -> dict:
    store = request.app.state.online
    if store is not None:
        updated = store.account_round_action(room_id, bearer(request), command.action_id,
                                             command.model_dump(exclude={"action_id"}))
        if updated is not None:
            return updated
    with open_draft(request, room_id, write=True) as (draft, rooms):
        if draft.abandoned and command.action != "abandon":
            raise HTTPException(409, "This draft has been left")
        if command.action != "abandon" and command.revision != draft.revision:
            raise HTTPException(409, "The draft has advanced. Refresh and retry.")
        cpu = draft.opponent == "cpu" and draft.turn == 1
        if command.action != "abandon" and not isinstance(draft, RoundDraft) and (command.action == "cpu") != cpu:
            raise HTTPException(422, "This action is outside the active competitor's turn")
        before = draft_snapshot(draft) if rooms is not None else None
        try:
            if command.action == "abandon":
                abandon_draft(draft)
            elif isinstance(draft, RoundDraft) and command.action != "timeout":
                seat = int(command.action == "cpu")
                if command.round is not None and (command.round != draft.round_number
                                                  or command.seat_revision != draft.round_seats[seat].revision):
                    raise HTTPException(409, "Your round has advanced. Refresh and retry.")
                draft.command(seat, command.action, command.ids, command.index, command.player_id, command.prime_id)
            else:
                execute_draft_action(draft, command.action, command.ids, command.index, command.player_id, command.prime_id)
            if draft.complete:
                start_match(draft)
            if rooms is not None:
                rooms.save(draft)
        except ValueError as exc:
            if before is not None:
                apply_snapshot(draft, before)
            raise HTTPException(422, str(exc)) from exc
        except Exception:
            if before is not None:
                apply_snapshot(draft, before)
            raise
        return draft.public()


@router.get("/drafts/{room_id}/swap/{index}")
def swap_options(room_id: str, index: int, request: Request) -> list[dict]:
    with open_draft(request, room_id) as (draft, _):
        if draft.abandoned:
            raise HTTPException(409, "This draft has been left")
        if isinstance(draft, RoundDraft):
            if draft.fulfilled(0) or not draft.owned(0, "swap") or "swap" not in draft.powers[0]:
                raise HTTPException(422, "Player Swap is unavailable this round")
            try:
                with draft.for_seat(0):
                    return [card.public() for card in draft.options_for_swap(index)]
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        if draft.complete or "swap" not in draft.powers[draft.turn] or (draft.opponent == "cpu" and draft.turn == 1):
            raise HTTPException(422, "Player Swap is unavailable this turn")
        try:
            return [card.public() for card in draft.options_for_swap(index)]
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc


@router.get("/drafts/{room_id}/lineups")
def draft_lineups(room_id: str, request: Request) -> list[dict]:
    with open_draft(request, room_id) as (draft, _):
        try:
            return comparison(draft)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc


@router.post("/drafts/{room_id}/match")
def draft_match(room_id: str, command: MatchRequest, request: Request) -> dict:
    with open_draft(request, room_id) as (draft, rooms):
        if rooms is None:
            if draft.result is None:
                raise HTTPException(422, "Finish drafting to see the match result")
            return draft.result
        if command.revision != draft.revision:
            raise HTTPException(409, "The draft has advanced. Refresh and retry.")
        try:
            result = start_match(draft, command.lineups)
            rooms.save(draft)
            return result
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc


@router.get("/drafts/{room_id}/match")
def saved_match(room_id: str, request: Request) -> dict:
    with open_draft(request, room_id) as (draft, _):
        if draft.result is None:
            raise HTTPException(404, "This draft has no match result yet")
        return draft.result


