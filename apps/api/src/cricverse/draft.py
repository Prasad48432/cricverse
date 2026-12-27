import random
from collections import Counter, defaultdict
from dataclasses import replace
from secrets import randbits, token_urlsafe
from threading import RLock
from time import time

from .draft_catalog import BOWLING_ROLES, DEFAULT_REQUIREMENTS, ROLES, Card, DraftCatalog, Pool
from .roster import Composition, SIZE

POWERS = ("reroll", "double", "prime", "swap")
SQUAD_SIZE = SIZE
TURN_SECONDS = 75
OFFER_SIZE = 6


def xi_name(name: str) -> str:
    return name if name.lower().endswith(" xi") else f"{name}'s XI"


def can_assign(choices: list[set[str]]) -> bool:
    """Check that every remaining slot can receive a different player identity."""
    choices.sort(key=len)
    owners: dict[str, int] = {}

    def place(slot: int, seen: set[str]) -> bool:
        for ident in choices[slot] - seen:
            seen.add(ident)
            if ident not in owners or place(owners[ident], seen):
                owners[ident] = slot
                return True
        return False

    return all(place(slot, set()) for slot in range(len(choices)))


class Draft:
    def __init__(
        self, catalog: DraftCatalog, opponent: str, mode: str, *,
        requirements: dict[str, int] | None = None, group_size: int = 1,
        names: tuple[str, str] | None = None, seed: int | None = None,
    ):
        self.catalog = catalog
        self.id = token_urlsafe(18)
        self.lock = RLock()
        self.rng = random.Random(seed if seed is not None else randbits(128))
        self.seed = self.rng.getrandbits(128)
        self.opponent, self.mode, self.group_size = opponent, mode, group_size
        self.composition = Composition(catalog.format, mode) if catalog.observed_roles and mode == "classic" else None
        default_names = ("Your XI", "CPU XI") if opponent == "cpu" else ("Player One XI", "Player Two XI")
        self.names = names or default_names
        if self.names[0].casefold() == self.names[1].casefold():
            raise ValueError("Choose different names for the custom XIs")
        self.requirements = requirements if mode == "roles" and requirements is not None else DEFAULT_REQUIREMENTS.copy()
        if (self.mode == "roles" and (set(self.requirements) != set(ROLES) or sum(self.requirements.values()) != SQUAD_SIZE
                or min(self.requirements.values()) < 0 or self.requirements["keeper"] < 1
                or sum(self.requirements[role] for role in BOWLING_ROLES) < 5)):
            raise ValueError("Role requirements need 11 slots, a keeper and five bowling options")
        self.stages = tuple(role for role in ROLES for _ in range(self.requirements[role]))
        self.squads: list[list[Card]] = [[], []]
        self.powers = [set(POWERS), set(POWERS)]
        self.turn = 0
        self.revision = 0
        self.deadline = time() + TURN_SECONDS
        self.pool: Pool | None = None
        self.offer: tuple[Card, ...] = ()
        self.orbit: list[dict[str, str]] = []
        self.spin_number = 0
        self.pool_rerolled = False
        self.double = False
        self.single_turn = False
        self.result: dict | None = None
        self.abandoned = False
        if not catalog.baseline or not self.feasible(self.squads):
            raise ValueError("This historical catalog has insufficient data for the draft rules")

    @property
    def complete(self) -> bool:
        return all(len(squad) == SQUAD_SIZE for squad in self.squads)

    @property
    def stage(self) -> str | None:
        if self.mode != "roles" or self.complete:
            return None
        return self.stages[len(self.squads[self.turn])]

    @property
    def picks_due(self) -> int:
        if self.complete:
            return 0
        if self.double:
            return 2
        if self.single_turn:
            return 1
        if self.stage is None:
            return 1
        return min(self.group_size, self.stages[len(self.squads[self.turn]):].count(self.stage))

    def feasible(self, squads: list[list[Card]]) -> bool:
        occupied = {card.id for squad in squads for card in squad}
        if len(occupied) != sum(map(len, squads)):
            return False
        available = {role: ids - occupied for role, ids in self.catalog.identities.items()}
        if self.composition:
            left, right = [list(self.composition.options(squad)) for squad in squads]
            for first in left:
                for second in right:
                    needed = first + second
                    if can_assign([available.get(role, set()) for role, count in needed.items() for _ in range(count)]):
                        return True
            return False
        needed = Counter()
        for squad in squads:
            remaining = SQUAD_SIZE - len(squad)
            if remaining < 0:
                return False
            if self.mode == "roles":
                for role in ROLES:
                    count = self.requirements[role] - sum(card.stage == role for card in squad)
                    if count < 0:
                        return False
                    needed[role] += count
            else:
                keeper = int(not any("keeper" in card.roles for card in squad))
                bowlers = max(0, 5 - sum(card.can_bowl and "keeper" not in card.roles for card in squad))
                flexible = remaining - keeper - bowlers
                if flexible < 0:
                    return False
                needed.update({"keeper": keeper, "bowling": bowlers, "any": flexible})
        return can_assign([
            available.get(role, set())
            for role, count in needed.items() for _ in range(count)
        ])

    def with_picks(self, picks: tuple[Card, ...], replacement: int | None = None,
                   *, squads: list[list[Card]] | None = None) -> list[list[Card]]:
        squads = [squad.copy() for squad in (self.squads if squads is None else squads)]
        if replacement is None:
            squads[self.turn].extend(replace(card, stage=self.stage) for card in picks)
        else:
            stage = squads[self.turn][replacement].stage
            squads[self.turn][replacement] = replace(picks[0], stage=stage)
        return squads

    def offer_for(self, pool: Pool, count: int) -> tuple[Card, ...]:
        if self.composition:
            cards = pool.cards
            return cards if self.pick_options(cards, count) else ()
        occupied = {card.id for squad in self.squads for card in squad}
        candidates = [
            card for card in pool.cards if card.id not in occupied and self.matches_stage(card, self.stage)
        ]
        self.rng.shuffle(candidates)
        eligible = [card for card in candidates if self.feasible(self.with_picks((card,)))]
        if count == 1:
            return tuple(eligible[:OFFER_SIZE])
        for i, card in enumerate(eligible):
            for other in eligible[i + 1:]:
                if self.feasible(self.with_picks((card, other))):
                    extra = [candidate for candidate in eligible if candidate.id not in (card.id, other.id)]
                    return (card, other, *extra[:OFFER_SIZE - 2])
        return ()

    def matches_stage(self, card: Card, stage: str | None) -> bool:
        return stage is None or (stage in card.roles and (stage not in BOWLING_ROLES or card.can_bowl))

    def pick_options(self, cards: tuple[Card, ...], count: int) -> dict[str, list[str]]:
        candidates = [card for card in cards if self.feasible(self.with_picks((card,)))]
        options = {card.id: [] for card in candidates}
        if count == 1:
            return options
        for index, card in enumerate(candidates):
            for other in candidates[index + 1:]:
                if self.feasible(self.with_picks((card, other))):
                    options[card.id].append(other.id)
                    options[other.id].append(card.id)
        return {ident: partners for ident, partners in options.items() if partners}

    def unavailable(self, card: Card) -> str:
        if any(card.id == item.id for squad in self.squads for item in squad):
            return "Already drafted."
        squad = self.with_picks((card,))[self.turn]
        if self.picks_due > 1 and self.feasible(self.with_picks((card,))):
            return "No legal partner for this pick."
        return self.composition.reason(squad) if self.composition else "This pick prevents a valid playing XI."

    def spin(self, *, reroll: bool = False) -> None:
        if not reroll and self.pool is not None:
            raise ValueError("Draft from the revealed pool or use a power")
        candidates = list(self.catalog.pools)
        self.rng.shuffle(candidates)
        orbit = candidates
        if self.catalog.country_by_pool:
            by_country: dict[str, list[Pool]] = defaultdict(list)
            for pool in candidates:
                by_country[self.catalog.country_by_pool[pool.key]].append(pool)
            country_pools = list(by_country.values())
            self.rng.shuffle(country_pools)
            candidates = [pool for periods in country_pools for pool in periods]
            orbit = [periods[0] for periods in country_pools]
        for pool in candidates:
            if self.pool and pool.key == self.pool.key:
                continue
            offer = self.offer_for(pool, self.picks_due)
            if offer:
                self.pool, self.offer = pool, offer
                self.orbit = [item.public() for item in orbit[:8] if item.key != pool.key] + [pool.public()]
                self.spin_number += 1
                self.pool_rerolled = reroll
                return
        if not reroll and self.picks_due == 2:
            if self.double:
                self.double = False
                self.powers[self.turn].add("double")
            self.single_turn = True
            self.spin()
            return
        raise ValueError("There is no other valid historical pool for this turn")

    def options_for_swap(self, index: int) -> list[Card]:
        from itertools import combinations

        if self.pool is None:
            raise ValueError("Spin to reveal a pool first")
        squad = self.squads[self.turn]
        if index < 0 or index >= len(squad):
            raise ValueError("Choose a player from the active squad")
        selected = squad[index]
        occupied = {card.id for team in self.squads for card in team}
        replacements = []
        for card in self.pool.cards:
            if card.id in occupied or not self.matches_stage(card, selected.stage):
                continue
            updated = self.with_picks((card,), replacement=index)
            if not self.feasible(updated):
                continue
            eligible = [item for item in self.pool.cards if self.matches_stage(item, self.stage)
                        and self.feasible(self.with_picks((item,), squads=updated))]
            due = self.picks_due
            can_finish_turn = bool(eligible) if due == 1 else any(
                self.feasible(self.with_picks(pair, squads=updated)) for pair in combinations(eligible, due)
            )
            if can_finish_turn:
                replacements.append(card)
        return replacements

    def power(self, name: str, index: int | None, player_id: str | None) -> None:
        if name not in POWERS or name == "prime":
            raise ValueError("This power is unavailable")
        if name not in self.powers[self.turn]:
            raise ValueError("This power has already been used")
        if name == "reroll":
            if self.pool is None:
                raise ValueError("Spin to reveal a pool first")
            self.spin(reroll=True)
        elif name == "double":
            if self.pool is None or self.picks_due != 1 or len(self.squads[self.turn]) > 9:
                raise ValueError("Double Pick needs a revealed pool and two roster slots")
            if self.stage is not None and self.stages[len(self.squads[self.turn]) + 1] != self.stage:
                raise ValueError("Double Pick needs two remaining slots in this stage")
            if not self.pick_options(self.offer, 2):
                raise ValueError("This pool cannot supply two valid picks")
            self.double = True
        else:
            if self.pool is None:
                raise ValueError("Spin to reveal a pool first")
            squad = self.squads[self.turn]
            if index is None or not 0 <= index < len(squad):
                raise ValueError("Choose a player from the active squad")
            candidate = next((card for card in self.options_for_swap(index) if card.id == player_id), None)
            if candidate is None:
                raise ValueError("Choose an eligible replacement from the current pool")
            before = self.squads
            powers_used = ("swap", "reroll") if self.pool_rerolled else ("swap",)
            self.squads = self.with_picks((replace(candidate, powers_used=powers_used),), replacement=index)
            updated = self.offer_for(self.pool, self.picks_due)
            if not updated:
                self.squads = before
                raise ValueError("This swap would leave no legal pick in the current pool")
            self.offer = updated
        self.powers[self.turn].remove(name)

    def pick(self, ids: list[str], prime_id: str | None = None) -> None:
        if len(ids) != self.picks_due or len(set(ids)) != len(ids):
            raise ValueError(f"Select {self.picks_due} distinct players")
        by_id = {card.id: card for card in self.offer}
        if any(ident not in by_id for ident in ids):
            raise ValueError("Choose players from the current historical offer")
        if prime_id is not None:
            if "prime" not in self.powers[self.turn] or prime_id not in ids:
                raise ValueError("Apply Prime Time to one of the current picks")
            prime = self.catalog.prime_for(by_id[prime_id])
            if prime is None:
                raise ValueError("No qualifying prime profile exists for this player")
            by_id[prime_id] = replace(by_id[prime_id], prime=prime)
        powers_used = tuple(power for power, used in (("double", self.double), ("reroll", self.pool_rerolled)) if used)
        squads = self.with_picks(tuple(replace(by_id[ident], powers_used=powers_used) for ident in ids))
        if not self.feasible(squads):
            raise ValueError(self.unavailable(by_id[ids[0]]) if len(ids) == 1 else "These picks prevent a valid playing XI")
        self.squads = squads
        if prime_id is not None:
            self.powers[self.turn].remove("prime")
        self.finish_pick()

    def finish_pick(self) -> None:
        squads = self.squads
        other = 1 - self.turn
        if len(squads[other]) < SQUAD_SIZE:
            self.turn = other
        self.pool, self.offer = None, ()
        self.pool_rerolled = False
        self.double = False
        self.single_turn = False
        self.deadline = time() + TURN_SECONDS

    def best_picks(self) -> list[str]:
        from itertools import combinations

        squad = self.squads[self.turn]
        need_keeper = not any("keeper" in card.roles for card in squad)
        need_bowling = sum(card.can_bowl for card in squad) < 5
        need_openers = sum("opener" in card.roles for card in squad) < 2

        def value(card: Card) -> float:
            return (card.rating + 12 * (need_keeper and "keeper" in card.roles)
                    + 7 * (need_bowling and card.can_bowl) + 4 * (need_openers and "opener" in card.roles))

        best = max(
            (cards for cards in combinations(self.offer, self.picks_due) if self.feasible(self.with_picks(cards))),
            key=lambda cards: sum(map(value, cards)),
        )
        return [card.id for card in best]

    def cpu_step(self) -> None:
        if self.pool is None:
            self.spin()
            return
        squad = self.squads[self.turn]
        available = self.powers[self.turn]
        if "swap" in available and len(squad) >= 4:
            for index in sorted(range(len(squad)), key=lambda i: squad[i].rating)[:2]:
                upgrades = self.options_for_swap(index)
                best = max(upgrades, key=lambda card: card.rating, default=None)
                if best and best.rating > squad[index].rating + 14:
                    self.power("swap", index, best.id)
                    return
        options = self.pick_options(self.offer, self.picks_due)
        strongest = max(card.rating for card in self.offer if card.id in options)
        attempts = []
        if strongest < 48:
            attempts.append("reroll")
        if strongest >= 55 and len(squad) >= 2:
            attempts.append("double")
        for power in attempts:
            if power in available:
                try:
                    self.power(power, None, None)
                    return
                except ValueError:
                    continue
        ids = self.best_picks()
        upgrades = [(prime["era_value"] - card.active["era_value"], card.id)
                    for card in self.offer if "prime" in available and card.id in ids
                    and (prime := self.catalog.prime_for(card))]
        improvement, prime_id = max(upgrades, default=(0, None))
        self.pick(ids, prime_id if improvement > 0.025 else None)

    def timeout(self) -> None:
        if time() < self.deadline:
            raise ValueError("The turn clock has not expired")
        if self.pool is None:
            self.spin()
        self.pick(self.best_picks())

    def public(self, *, reveal_offer: bool = True) -> dict:
        options = self.pick_options(self.offer, self.picks_due) if reveal_offer and self.offer else {}

        def offer_card(card: Card) -> dict:
            prime = self.catalog.prime_for(card) if card.id in options and "prime" in self.powers[self.turn] else None
            return {
                **card.public(prime is not None),
                "prime_preview": replace(card, prime=prime).public() if prime is not None else None,
                "unavailable_reason": None if card.id in options else self.unavailable(card),
                "partners": options.get(card.id, []),
            }

        return {
            "id": self.id, "revision": self.revision, "format": self.catalog.format,
            "opponent": self.opponent, "mode": self.mode, "names": self.names, "turn": self.turn,
            "stage": self.stage, "picks_due": self.picks_due, "deadline": self.deadline,
            "pool": self.pool.public() if self.pool else None,
            "offer": [offer_card(card) for card in self.offer] if reveal_offer else [],
            "orbit": self.orbit, "spin_number": self.spin_number,
            "squads": [[card.public() for card in squad] for squad in self.squads],
            "composition": {"limits": self.composition.limits, "bowling": self.composition.bowling} if self.composition else None,
            "powers": [[power for power in POWERS if power in available] for available in self.powers],
            "requirements": self.requirements, "complete": self.complete, "finished": self.result is not None,
            "abandoned": self.abandoned,
            "catalog_version": self.catalog.version,
        }
