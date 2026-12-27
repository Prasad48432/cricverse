from dataclasses import replace

from cricverse.simulation.formats import simulate_format
from cricverse.simulation.ipl import Lineup, Player
from cricverse.simulation.neutral import neutral_weights
from cricverse.simulation.outcomes import BATTER_BOWLER_OUTCOMES, OUTCOMES, OUTCOME_INDEX, PHASES


def phases(distribution):
    return {phase: distribution for phase in PHASES}


def profile(**adjustments):
    weights = [0.001] * len(OUTCOMES)
    for code, weight in {"bat_0": 0.39, "bat_1": 0.34, "bat_2": 0.08, "bat_4": 0.10,
                         "bat_6": 0.04, "wicket": 0.045, **adjustments}.items():
        weights[OUTCOME_INDEX[code]] = weight
    return phases(tuple(weight / sum(weights) for weight in weights))


def test_matchup_evidence_applies_only_to_the_observed_period_and_phase():
    baseline = profile()
    batter = Player("batter", "Batter", baseline, baseline, "2024")
    bowler = Player("bowler", "Bowler", baseline, baseline, "2024")
    counts = tuple(18 if index == OUTCOME_INDEX["wicket"] else 0 for index in BATTER_BOWLER_OUTCOMES)
    weights = neutral_weights(baseline, {"2024": baseline}, {("2024", "batter", "bowler", "death"): counts})
    wicket, wide = OUTCOME_INDEX["wicket"], OUTCOME_INDEX["wide_1"]

    reference = weights(batter, bowler, "middle")
    observed = weights(batter, bowler, "death")
    assert 0 < observed[wicket] - reference[wicket] < 0.2
    assert observed[wide] == reference[wide]
    assert weights(replace(batter, period="2025"), bowler, "death") == reference
    assert weights(replace(batter, period=None), bowler, "death") == reference
    assert weights(replace(batter, batting=profile(wide_1=0.1)), bowler, "death")[wide] == reference[wide]
    assert weights(batter, replace(bowler, bowling=profile(wide_1=0.1)), "death")[wide] > reference[wide]


def test_fixed_pitch_draft_rewards_stronger_profiles_and_replays_a_seed():
    baseline = profile()

    def team(name, batting, bowling):
        xi = tuple(Player(f"{name}-{i}", name, batting, bowling) for i in range(11))
        return Lineup(name, xi, tuple(player.id for player in xi[6:]) * 4)

    better = team("Strong XI", profile(bat_4=0.15, bat_6=0.055, wicket=0.034),
                  profile(bat_0=0.43, bat_4=0.082, bat_6=0.029, wicket=0.058))
    weaker = team("Average XI", baseline, baseline)
    weights = neutral_weights(baseline, {}, {})

    def simulate(seed):
        teams = (better, weaker) if seed % 2 == 0 else (weaker, better)
        return simulate_format("ipl", teams, baseline, seed, weight_model=weights)

    first = simulate(8)
    assert first == simulate(8)
    assert first.rules_version == "ipl-3"
    assert sum(simulate(seed).winner == better.name for seed in range(80)) >= 60


def test_prime_matchup_requires_the_selected_overlapping_windows_and_phase():
    baseline = profile()
    batter = Player("batter", "Batter", baseline, baseline, prime=True)
    bowler = Player("bowler", "Bowler", baseline, baseline, "2024")
    counts = tuple(32 if index == OUTCOME_INDEX["wicket"] else 0 for index in BATTER_BOWLER_OUTCOMES)
    evidence = {}
    direct = {("prime", "2024", "batter", "bowler", "middle"): counts}
    weights = neutral_weights(baseline, {}, {}, direct, apply_prime_matchups=True)
    reference = weights(batter, bowler, "death")
    assert weights(batter, replace(bowler, period="2025"), "middle") == reference
    assert weights(replace(batter, prime=False), bowler, "middle") == reference
    assert weights(batter, bowler, "middle")[OUTCOME_INDEX["wicket"]] > reference[OUTCOME_INDEX["wicket"]]
    live = neutral_weights(baseline, {}, {}, direct, evidence=evidence)
    assert live(batter, bowler, "middle") == reference
    assert evidence == {("batter", "bowler", "middle"): counts}
