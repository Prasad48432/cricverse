from collections.abc import Mapping
from functools import lru_cache

from .ipl import Distribution, Player
from .outcomes import BATTER_BOWLER_OUTCOMES, OUTCOMES, OUTCOME_INDEX, Phase

PITCH = {"id": "neutral-v1", "name": "Neutral pitch"}

MatchupKey = tuple[str, str, str, Phase]
PrimeMatchupKey = tuple[str, str, str, str, Phase]
MatchupCounts = tuple[int, ...]
BOWLER_EXTRAS = tuple(i for i, outcome in enumerate(OUTCOMES) if outcome.extra_kind in ("wide", "no_ball"))
RUN_OUT = OUTCOME_INDEX["run_out"]


def neutral_weights(
    baseline: Mapping[Phase, Distribution],
    period_baselines: Mapping[str, Mapping[Phase, Distribution]],
    matchups: Mapping[MatchupKey, MatchupCounts],
    prime_matchups: Mapping[PrimeMatchupKey, MatchupCounts] | None = None,
    *,
    evidence: dict[tuple[str, str, Phase], MatchupCounts] | None = None,
    apply_prime_matchups: bool = False,
):
    """Combine the selected profiles on the same format baseline for every fixture."""

    @lru_cache(maxsize=4096)
    def combine(bat: Distribution, bowl: Distribution, reference: Distribution,
                phase: Phase, counts: MatchupCounts) -> Distribution:
        neutral = baseline[phase]
        weights = list(neutral)
        contest = [bat[i] * (bowl[i] / reference[i]) ** 0.55 for i in BATTER_BOWLER_OUTCOMES]
        mass = sum(neutral[i] for i in BATTER_BOWLER_OUTCOMES)
        total = sum(contest)
        sample = sum(counts)
        influence = min(0.35, sample / (sample + 90))
        for offset, index in enumerate(BATTER_BOWLER_OUTCOMES):
            estimate = contest[offset] / total
            observed = counts[offset] / sample if sample else estimate
            weights[index] = mass * ((1 - influence) * estimate + influence * observed)
        # Wides and no-balls follow the bowler. Byes and leg byes use the neutral rate.
        for index in BOWLER_EXTRAS:
            weights[index] *= (bowl[index] / reference[index]) ** 0.55
        weights[RUN_OUT] *= (bat[RUN_OUT] / neutral[RUN_OUT]) ** 0.5
        return tuple(weights)

    def weights(batter: Player, bowler: Player, phase: Phase) -> Distribution:
        reference = bowler.bowling_baseline or period_baselines.get(bowler.period, baseline)
        counts = ()
        if batter.period is not None and batter.period == bowler.period:
            counts = matchups.get((batter.period, batter.id, bowler.id, phase), ())
        elif prime_matchups is not None and (batter.prime or bowler.prime):
            counts = prime_matchups.get(("prime" if batter.prime else batter.period,
                                         "prime" if bowler.prime else bowler.period,
                                         batter.id, bowler.id, phase), ())
        if counts and evidence is not None:
            evidence[batter.id, bowler.id, phase] = counts
        if (batter.prime or bowler.prime) and not apply_prime_matchups:
            counts = ()
        return combine(batter.batting[phase], bowler.bowling[phase], reference[phase], phase, counts)

    return weights
