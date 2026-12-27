from collections import defaultdict
from dataclasses import dataclass
from statistics import mean, pstdev

from .data.roles import PRIMARY_ROLES
from .draft_teams import COUNTRIES_BY_FORMAT, country_key

ROLES = ("opener", "middle", "keeper", "all_rounder", "bowler")
DEFAULT_REQUIREMENTS = dict(zip(ROLES, (2, 3, 1, 2, 3), strict=True))
BOWLING_ROLES = {"all_rounder", "bowler"}
MIN_POOL_SIZE = 5


@dataclass(frozen=True)
class Card:
    team: str
    period: str
    profile: dict
    roles: tuple[str, ...]
    stage: str | None = None
    prime: dict | None = None
    powers_used: tuple[str, ...] = ()

    @property
    def id(self) -> str:
        return self.profile["player_id"]

    @property
    def active(self) -> dict:
        return self.prime or self.profile

    @property
    def primary_role(self) -> str:
        return self.profile.get("primary_role") or next(
            (role for role in self.roles if role in PRIMARY_ROLES), "batter"
        )

    @property
    def can_bowl(self) -> bool:
        return self.profile.get("can_bowl", bool(BOWLING_ROLES.intersection(self.roles)))

    @property
    def rating(self) -> float:
        rating = self.active.get("rating", self.profile["rating"])
        return rating if rating is not None else 50

    def public(self, prime_available: bool = False) -> dict:
        active = self.active
        period = self.period
        if self.prime:
            start, end = active["start_year"], active["end_year"]
            period = str(start) if start == end else f"{start}–{end}"
        return {
            "id": self.id, "name": self.profile["name"], "team": self.team,
            "kit_team": active.get("kit_team") or self.team,
            "period": period, "original_period": self.period, "rating": self.rating,
            "rating_period": period, "role": self.stage or self.roles[0], "roles": self.roles,
            "matches": active["matches"], "stats": active["stats"],
            "prime": self.prime is not None, "prime_available": prime_available,
            "powers_used": (*self.powers_used, "prime") if self.prime else self.powers_used,
            "era_value": active["era_value"], "can_bowl": self.can_bowl,
            "primary_role": self.primary_role, "secondary_roles": active.get("secondary_roles", []),
            "batting_position": active.get("batting_position"), "bowling_style": active.get("bowling_style"),
            "role_evidence": active.get("role_evidence", self.profile.get("role_evidence", {})),
            "confidence": active.get("confidence"),
        }


@dataclass(frozen=True)
class Pool:
    team: str
    period: str
    cards: tuple[Card, ...]

    @property
    def key(self) -> tuple[str, str]:
        return self.team, self.period

    def public(self) -> dict[str, str]:
        return {"team": self.team, "period": self.period}


def eligible_roles(profile: dict) -> tuple[str, ...]:
    evidence = profile.get("role_evidence", {})
    primary = profile.get("primary_role")
    if primary == "keeper":
        return ("keeper",)
    if primary == "all_rounder":
        return ("all_rounder",)
    if primary == "bowler":
        return ("bowler",)
    if primary == "batter":
        position = profile["batting_position"]
        return ("opener", "middle") if position is None else ("opener",) if position <= 2 else ("middle",)
    batting = profile["stats"]["bat"]["balls"]
    bowling = profile["stats"]["bowl"]["balls"]
    appearances = evidence.get("batting_innings", 0)
    opening = evidence.get("opening_innings", 0)
    middle = evidence.get("middle_innings", 0)
    roles = []
    if evidence.get("stumpings", 0):
        roles.append("keeper")
    if bowling >= 18 and bowling > batting:
        roles.append("bowler")
    if bowling >= 36 and batting >= 0.75 * bowling:
        roles.append("all_rounder")
    if batting and opening and opening * 2 >= appearances:
        roles.append("opener")
    if batting and (middle or not opening):
        roles.append("middle")
    # Keep part-time qualification separate from the observed batting position.
    if bowling >= 18 and not any(role in BOWLING_ROLES for role in roles):
        if batting >= 24 and bowling * 3 >= batting:
            roles.append("all_rounder")
    return tuple(roles)


class DraftCatalog:
    def __init__(self, data: dict):
        self.format = data["format"]
        self.version = data["version"]
        self.source = data["source"]
        stat_version = data.get("stat_version")
        self.observed_roles = stat_version in {"cricsheet-profiles-3", "cricsheet-profiles-4", "cricsheet-profiles-5"}
        self.neutral_pitch = stat_version in {"cricsheet-profiles-4", "cricsheet-profiles-5"}
        self.prime_matchups = {
            (batting_period, bowling_period, batter, bowler, phase): tuple(counts)
            for gender, batting_period, bowling_period, batter, bowler, phase, counts in data.get("prime_matchups", [])
            if gender == "male"
        } if stat_version == "cricsheet-profiles-5" else None
        self.period_baselines = {
            row["period"]: {phase: tuple(weights) for phase, weights in row["phases"].items()}
            for row in data["baselines"] if row["gender"] == "male"
        }
        self.matchups = {
            (period, batter, bowler, phase): tuple(counts)
            for gender, period, batter, bowler, phase, counts in data.get("matchups", [])
            if gender == "male"
        }
        self.baseline = {
            phase: tuple(weights)
            for phase, weights in data.get("format_baselines", {}).get("male", {}).items()
        }
        profiles = {
            (row["period"], row["player_id"]): row for row in data["profiles"]
            if row["gender"] == "male" and (self.observed_roles or row["rating"] is not None)
        }
        self.primes = {
            row["player_id"]: dict(row) for row in data["primes"]
            if row["gender"] == "male" and "matches" in row
        }
        by_role = defaultdict(list)
        for prime in self.primes.values():
            by_role[prime["role"]].append(prime["era_value"])
        ratings = {role: (mean(values), pstdev(values)) for role, values in by_role.items()}
        for prime in self.primes.values():
            center, spread = ratings[prime["role"]]
            z = (prime["era_value"] - center) / spread if spread else 0
            prime["rating"] = round(max(0, min(100, 50 + 15 * z)), 2)
        pools = []
        active_pools = []
        allowed = COUNTRIES_BY_FORMAT.get(self.format)
        self.country_by_pool: dict[tuple[str, str], str] = {}
        self.identities: dict[str, set[str]] = defaultdict(set)
        for group in data["pools"]:
            if group["gender"] != "male":
                continue
            team, period = group["team"], group["period"]
            cards = []
            for player_id in group["members"]:
                profile = profiles.get((period, player_id))
                if profile is not None and (roles := eligible_roles(profile)):
                    cards.append(Card(team, period, profile, roles))
            if len(cards) < MIN_POOL_SIZE:
                continue
            pool = Pool(team, period, tuple(cards))
            pools.append(pool)
            if allowed is not None:
                country = country_key(team)
                if country not in allowed:
                    continue
                self.country_by_pool[pool.key] = country
            active_pools.append(pool)
            for card in cards:
                self.identities["any"].add(card.id)
                for role in card.roles:
                    if self.observed_roles and role == "bowler" and not card.can_bowl:
                        continue
                    self.identities[role].add(card.id)
                if card.can_bowl and "keeper" not in card.roles:
                    self.identities["bowling"].add(card.id)
                self.identities["primary:" + card.primary_role].add(card.id)
                if card.can_bowl:
                    self.identities["capable:" + card.primary_role].add(card.id)
        self.pools = tuple(active_pools)
        # Keep lookups for cards already drafted from historical pools.
        self.by_key = {pool.key: pool for pool in pools}
        self.cards = {(card.team, card.period, card.id): card for pool in pools for card in pool.cards}

    def prime_for(self, card: Card) -> dict | None:
        prime = self.primes.get(card.id)
        if prime and self.observed_roles and (
            (card.can_bowl and not prime["can_bowl"])
            or (card.primary_role == "keeper" and not prime["keeper_eligible"])
        ):
            return None
        return prime
