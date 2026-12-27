import json
import sqlite3
from contextlib import closing
from dataclasses import replace
from pathlib import Path

from fastapi.encoders import jsonable_encoder

from .draft import POWERS, Draft
from .draft_catalog import Card, DraftCatalog
from .draft_round import RoundDraft, RoundSeat
from .draft_teams import COUNTRIES_BY_FORMAT


def card_key(card: Card) -> list:
    return [card.team, card.period, card.id, card.stage, card.prime is not None, card.powers_used]


def apply_snapshot(draft: Draft, value: dict) -> Draft:
    def card_from(key: list) -> Card:
        team, period, ident, stage, prime, *used = key
        card = draft.catalog.cards[team, period, ident]
        return replace(card, stage=stage, prime=draft.catalog.primes[ident] if prime else None,
                       powers_used=tuple(used[0]) if used else ())

    draft.id = value["id"]
    draft.turn = value["turn"]
    draft.revision = value["revision"]
    draft.deadline = value["deadline"]
    draft.squads = [[card_from(key) for key in squad] for squad in value["squads"]]
    draft.powers = [set(items).intersection(POWERS) for items in value["powers"]]
    draft.pool = draft.catalog.by_key[tuple(value["pool"])] if value["pool"] else None
    draft.offer = tuple(card_from(key) for key in value["offer"])
    draft.orbit = value["orbit"]
    draft.spin_number = value["spin_number"]
    draft.pool_rerolled = value.get("pool_rerolled", False)
    draft.double = value["double"]
    draft.single_turn = value["single_turn"]
    draft.seed = value["seed"]
    rng_version, state, gaussian = value["rng"]
    draft.rng.setstate((rng_version, tuple(state), gaussian))
    draft.result = value["result"]
    draft.abandoned = value.get("abandoned", False)
    if isinstance(draft, RoundDraft):
        state = value["round_state"]
        draft.round_number, draft.round_started = state["number"], state["started"]
        draft.round_seats = [
            RoundSeat(**{**seat,
                "pool": draft.catalog.by_key[tuple(seat["pool"])] if seat["pool"] else None,
                "offer": tuple(card_from(key) for key in seat["offer"]),
            }) for seat in state["seats"]
        ]
    return draft


def draft_snapshot(draft: Draft, *, include_result: bool = True) -> dict:
    value = {
        "id": draft.id, "format": draft.catalog.format, "version": draft.catalog.version,
        "opponent": draft.opponent, "mode": draft.mode, "names": draft.names,
        "requirements": draft.requirements, "group_size": draft.group_size,
        "seed": draft.seed, "rng": draft.rng.getstate(), "turn": draft.turn,
        "revision": draft.revision, "deadline": draft.deadline, "pool": draft.pool.key if draft.pool else None,
        "squads": [[card_key(card) for card in squad] for squad in draft.squads],
        "powers": [sorted(items) for items in draft.powers],
        "offer": [card_key(card) for card in draft.offer], "orbit": draft.orbit,
        "spin_number": draft.spin_number, "double": draft.double, "single_turn": draft.single_turn,
        "pool_rerolled": draft.pool_rerolled,
        "result": jsonable_encoder(draft.result) if include_result else None,
        "abandoned": draft.abandoned,
    }
    if isinstance(draft, RoundDraft):
        value["round_state"] = {
            "number": draft.round_number, "started": draft.round_started, "account_seats": draft.account_seats,
            "seats": [{**vars(seat), "pool": seat.pool.key if seat.pool else None,
                       "offer": [card_key(card) for card in seat.offer]} for seat in draft.round_seats],
        }
    return value


def restore_draft(value: dict, catalogs: dict[str, DraftCatalog]) -> Draft:
    catalog = catalogs.get(value["version"], catalogs.get(value["format"]))
    if catalog is None or value["version"] != catalog.version:
        raise ValueError("This draft needs its original historical catalog version")
    round_state = value.get("round_state")
    draft_type = RoundDraft if round_state else Draft
    settings = {"account_seats": round_state["account_seats"]} if round_state else {}
    draft = draft_type(
        catalog, value["opponent"], value["mode"], requirements=value["requirements"],
        group_size=value["group_size"], names=tuple(value["names"]), **settings,
    )
    apply_snapshot(draft, value)
    if not draft.complete and not draft.abandoned and catalog.format in COUNTRIES_BY_FORMAT:
        def restrict_orbit(orbit):
            return [pool for pool in orbit or () if (pool["team"], pool["period"]) in catalog.country_by_pool]

        if isinstance(draft, RoundDraft):
            for index, seat in enumerate(draft.round_seats):
                if draft.fulfilled(index):
                    continue
                if seat.pool and seat.pool.key not in catalog.country_by_pool:
                    draft.round_seats[index] = RoundSeat(
                        spin_number=seat.spin_number, revision=seat.revision,
                        notice="This historical pool is no longer available. Spin to continue.",
                    )
                else:
                    seat.orbit = restrict_orbit(seat.orbit)
        else:
            draft.orbit = restrict_orbit(draft.orbit)
            if draft.pool and draft.pool.key not in catalog.country_by_pool:
                draft.pool, draft.offer, draft.orbit = None, (), []
                draft.pool_rerolled = draft.single_turn = False
                if draft.double:
                    draft.double = False
                    draft.powers[draft.turn].add("double")
    return draft


class LocalDraftStore:
    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")

    def save(self, draft: Draft) -> None:
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "INSERT INTO drafts VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
                (draft.id, json.dumps(draft_snapshot(draft), separators=(",", ":"), allow_nan=False)),
            )

    def load(self, room_id: str, catalogs: dict[str, DraftCatalog]) -> Draft | None:
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute("SELECT payload FROM drafts WHERE id = ?", (room_id,)).fetchone()
        if row is None:
            return None
        return restore_draft(json.loads(row[0]), catalogs)
