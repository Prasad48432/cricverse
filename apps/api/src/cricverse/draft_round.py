from contextlib import contextmanager
from dataclasses import dataclass
from time import time

from .draft import Draft, SQUAD_SIZE, TURN_SECONDS
from .draft_catalog import Card, Pool

# Presentation only. Picks and the round deadline stay authoritative.
DRAW_REVEAL_SECONDS = 1.83
ROOM_REVEAL_SECONDS = 2.45


@dataclass
class RoundSeat:
    pool: Pool | None = None
    offer: tuple[Card, ...] = ()
    orbit: list[dict[str, str]] | None = None
    spin_number: int = 0
    pool_rerolled: bool = False
    double: bool = False
    single_turn: bool = False
    pick_intent: str | None = None
    revision: int = 0
    outcome: str | None = None
    notice: str | None = None
    needs_pool: bool = False
    reveal_at: float | None = None


class RoundDraft(Draft):
    """Two private offers using the same roster rules and one authoritative deadline."""

    def __init__(self, *args, account_seats=(), **kwargs):
        super().__init__(*args, **kwargs)
        self.account_seats = tuple(account_seats)
        self.round_number = 1
        self.round_started = self.deadline - TURN_SECONDS
        self.round_seats = [RoundSeat(), RoundSeat()]
        self.inventory: dict[int, dict[str, int]] = {}
        self.pick_intent: str | None = None

    @contextmanager
    def for_seat(self, seat: int):
        # The existing rule engine accepts one offer at a time. Bind that offer
        # for the duration of a command or projection under the draft/row lock.
        current = self.round_seats[seat]
        names = ("pool", "offer", "orbit", "spin_number", "pool_rerolled", "double", "single_turn", "pick_intent")
        values = {name: getattr(self, name) for name in names}
        old_turn = self.turn
        self.turn = seat
        for name in names:
            setattr(self, name, getattr(current, name))
        try:
            yield current
        finally:
            for name in names:
                setattr(current, name, getattr(self, name))
                setattr(self, name, values[name])
            self.turn = old_turn

    def fulfilled(self, seat: int) -> bool:
        return len(self.squads[seat]) >= self.round_number

    @property
    def stage(self) -> str | None:
        return None if len(self.squads[self.turn]) == SQUAD_SIZE else super().stage

    @property
    def picks_due(self) -> int:
        return 0 if self.fulfilled(self.turn) else super().picks_due

    def owned(self, seat: int, power: str) -> bool:
        return seat not in self.account_seats or self.inventory.get(seat, {}).get(power, 0) > 0

    def require_power(self, seat: int, power: str) -> None:
        if not self.owned(seat, power):
            raise ValueError(f"No {power} power remains in your inventory")

    def finish_pick(self) -> None:
        if self.double:
            self.powers[self.turn].remove("double")
        self.double = False
        self.pick_intent = None

    def power(self, name: str, index: int | None, player_id: str | None) -> None:
        self.require_power(self.turn, name)
        super().power(name, index, player_id)
        if name == "double":
            # Activation is persisted, but the power is spent only with two legal picks.
            self.powers[self.turn].add("double")
        if name != "swap" or (self.double and self.pick_intent not in self.pick_options(self.offer, 2)):
            self.pick_intent = None

    def pick(self, ids: list[str], prime_id: str | None = None) -> None:
        if self.double:
            self.require_power(self.turn, "double")
        if prime_id is not None:
            self.require_power(self.turn, "prime")
        super().pick(ids, prime_id)

    def advance(self) -> None:
        if self.complete:
            self.round_number = SQUAD_SIZE
            return
        while not self.complete and all(self.fulfilled(seat) for seat in (0, 1)):
            self.round_number += 1
            self.round_started = time()
            self.deadline = self.round_started + TURN_SECONDS
            self.round_seats = [RoundSeat(spin_number=seat.spin_number) for seat in self.round_seats]

    def repair_offer(self, seat: int) -> None:
        if self.fulfilled(seat):
            return
        with self.for_seat(seat) as status:
            if self.pool is None:
                return
            if self.double and not self.pick_options(self.offer, 2):
                self.double = False
                status.notice = "Double Pick was cleared because the pool no longer has a legal pair."
            options = self.pick_options(self.offer, self.picks_due)
            if not options and self.pick_options(self.offer, 1):
                self.single_turn = True
                options = self.pick_options(self.offer, 1)
            if self.pick_intent not in options:
                self.pick_intent = None
            if options:
                if status.needs_pool:
                    status.notice = None
                status.needs_pool = False
                return
            refreshed = self.offer_for(self.pool, self.picks_due)
            if refreshed:
                self.offer = refreshed
                if status.needs_pool:
                    status.notice = None
                status.needs_pool = False
                return
            status.needs_pool = True
            status.notice = "This pool has no eligible players left. Draw another pool to continue."

    def command(self, seat: int, action: str, ids: list[str], index: int | None,
                player_id: str | None, prime_id: str | None) -> set[str]:
        if self.complete or self.fulfilled(seat):
            raise ValueError("Your XI has already fulfilled this round")
        if time() >= self.deadline:
            raise ValueError("The round clock has expired")
        before = self.powers[seat].copy()
        with self.for_seat(seat) as status:
            previous_spin = self.spin_number
            if status.needs_pool:
                if action not in ("spin", "cpu"):
                    raise ValueError("Draw another pool before using this action")
                self.pool = None
            if action == "spin":
                self.spin()
            elif action == "pick":
                self.pick(ids, prime_id)
            elif action == "cpu" and self.opponent == "cpu" and seat == 1:
                self.cpu_step()
            elif action == "intent":
                if not self.double or (player_id is not None and player_id not in self.pick_options(self.offer, 2)):
                    raise ValueError("Choose an eligible first pick")
                self.pick_intent = player_id
            elif action == "cancel_double":
                if not self.double:
                    raise ValueError("Double Pick is unavailable")
                self.double = False
                self.pick_intent = None
            else:
                self.power(action, index, player_id)
            spun = self.spin_number != previous_spin
            status.revision += 1
            status.notice = None
            status.needs_pool = False
            if self.fulfilled(seat):
                status.outcome = "confirmed"
        self.revision += 1
        if before != self.powers[seat] or action in ("pick", "cpu"):
            self.repair_offer(1 - seat)
        if spun:
            now = time()
            duration = ROOM_REVEAL_SECONDS if self.opponent == "local" and self.account_seats else DRAW_REVEAL_SECONDS
            status.reveal_at = min(now + duration, max(now, self.deadline - 2))
        self.advance()
        return before - self.powers[seat]

    def timeout(self) -> None:
        if time() < self.deadline:
            raise ValueError("The round clock has not expired")
        for seat in (0, 1):
            if self.fulfilled(seat):
                continue
            self.repair_offer(seat)
            with self.for_seat(seat) as status:
                self.double = False
                if self.pool is None or status.needs_pool:
                    self.pool = None
                    self.spin()
                if self.picks_due > 1 and not self.pick_options(self.offer, self.picks_due):
                    self.single_turn = True
                ids = self.best_picks()
                if len(ids) == 1 and self.pick_intent in self.pick_options(self.offer, 1):
                    ids = [self.pick_intent]
                self.pick(ids)
                status.outcome = "timed_out"
                status.needs_pool = False
                status.revision += 1
        self.advance()

    def public(self, *, reveal_offer: bool = True, seat: int = 0) -> dict:
        seats = []
        for index, state in enumerate(self.round_seats):
            fulfilled = self.fulfilled(index)
            seats.append({
                "status": state.outcome or ("fulfilled" if fulfilled else "selecting" if state.pool else "ready"),
                "pool": state.pool.public() if state.pool else None,
                "spin_number": state.spin_number, "fulfilled": fulfilled, "reveal_at": state.reveal_at,
            })
        with self.for_seat(seat) as state:
            view = super().public(reveal_offer=reveal_offer and not self.fulfilled(seat))
            view["orbit"] = view["orbit"] or []
            if not self.owned(seat, "prime"):
                for card in view["offer"]:
                    card["prime_preview"], card["prime_available"] = None, False
            view.update(
                round=self.round_number, round_started=self.round_started, round_seconds=TURN_SECONDS,
                server_time=time(), seat_revision=state.revision, participants=seats, notice=state.notice,
                double_active=state.double, pick_intent=state.pick_intent, needs_pool=state.needs_pool,
                inventory=self.inventory.get(seat),
            )
        return view
