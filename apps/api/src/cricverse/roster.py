from collections import Counter
from itertools import product

from .data.roles import PRIMARY_ROLES

SIZE = 11
DEFAULT_LIMITS = {"keeper": (1, 2), "batter": (3, 5), "all_rounder": (1, 4), "bowler": (3, 5)}
DEFAULT_BOWLING = 5
# Format and draft-style overrides use the same structure as the defaults.
OVERRIDES = {}
LABELS = {"keeper": "Wicketkeeper", "batter": "Batter", "all_rounder": "All-rounder", "bowler": "Bowler"}


class Composition:
    def __init__(self, format_name: str, mode: str):
        self.limits, self.bowling = OVERRIDES.get((format_name, mode), (DEFAULT_LIMITS, DEFAULT_BOWLING))
        self.targets = tuple(
            target for target in product(*(range(low, high + 1) for low, high in self.limits.values()))
            if sum(target) == SIZE
        )

    def counts(self, squad):
        return Counter(card.primary_role for card in squad)

    def options(self, squad):
        counts = self.counts(squad)
        remaining = SIZE - len(squad)
        bowling = max(0, self.bowling - sum(card.can_bowl and card.primary_role != "keeper" for card in squad))
        for target in self.targets:
            missing = dict(zip(PRIMARY_ROLES, (n - counts[role] for role, n in zip(PRIMARY_ROLES, target)), strict=True))
            if min(missing.values()) < 0 or bowling > remaining - missing["keeper"]:
                continue
            # Capable identities fill a subset of role-specific slots, with all seats sharing the same identity pool.
            eligible = ("all_rounder", "bowler", "batter")
            for allotment in product(*(range(min(missing[role], bowling) + 1) for role in eligible)):
                if sum(allotment) != bowling:
                    continue
                result = Counter({f"primary:{role}": count for role, count in missing.items()})
                for role, count in zip(eligible, allotment, strict=True):
                    result[f"primary:{role}"] -= count
                    result[f"capable:{role}"] = count
                yield result

    def reason(self, squad) -> str:
        counts = self.counts(squad)
        for role, (_, maximum) in self.limits.items():
            if counts[role] > maximum:
                return f"{LABELS[role]} limit reached."
        remaining = SIZE - len(squad)
        minimums = sum(max(0, n - counts[role]) for role, (n, _) in self.limits.items())
        if minimums > remaining:
            return "Insufficient remaining roster slots for required roles."
        keepers = max(0, self.limits["keeper"][0] - counts["keeper"])
        bowlers = sum(card.can_bowl and card.primary_role != "keeper" for card in squad)
        if self.bowling - bowlers > remaining - keepers:
            return "Required bowling options remaining."
        return "This selection leaves too few eligible players to complete both XIs."
