from collections import Counter
from itertools import chain, repeat

import pytest

from cricverse.simulation.ipl import End, Lineup, Player, play_innings, play_match, simulate
from cricverse.simulation.outcomes import OUTCOMES, PHASES

OUTCOME = {outcome.code: outcome for outcome in OUTCOMES}


def teams():
    weights = tuple(1 / len(OUTCOMES) for _ in OUTCOMES)
    model = dict.fromkeys(PHASES, weights)
    return tuple(
        Lineup(
            prefix, tuple(Player(prefix + str(i), prefix + str(i), model, model) for i in range(11)),
            tuple(prefix + str(i % 5) for i in range(20)),
        )
        for prefix in ("A", "B")
    )


def script(*codes):
    sequence = iter(codes)
    return lambda *_: OUTCOME[next(sequence)]


def test_over_extras_free_hit_rotation_and_target():
    a, b = teams()
    plan = tuple(b.batting_order[i % 5] for i in range(20))
    innings = play_innings(
        a.name, b.name, a.batting_order, plan,
        script("bat_1", "no_ball_1", "wide_1", "wicket", "leg_bye_1", "bye_2", "bat_0", "bat_1", "bat_6"),
        target=11,
    )
    assert [ball.striker for ball in innings.deliveries] == ["A0", "A1", "A0", "A0", "A0", "A1", "A1", "A1", "A1"]
    assert [ball.free_hit for ball in innings.deliveries][2:5] == [True, True, False]
    assert innings.runs == 14
    assert innings.wickets == 0
    assert innings.legal_balls == 7
    assert innings.end == End.TARGET
    assert innings.deliveries[-1].bowler == "B1"


def test_chase_can_end_on_illegal_ball():
    a, b = teams()
    plan = tuple(b.batting_order[i % 5] for i in range(20))
    innings = play_innings("A", "B", a.batting_order, plan, script("wide_1"), target=1)
    assert (innings.end, innings.runs, innings.legal_balls) == (End.TARGET, 1, 0)


@pytest.mark.parametrize(("code", "target", "bat_runs", "extras", "legal"), [
    ("bat_3", 2, 2, 0, 1), ("bat_4", 2, 4, 0, 1), ("wide_3", 2, 0, 2, 0),
    ("no_ball_6", 1, 0, 1, 0), ("no_ball_3", 2, 1, 1, 0), ("bye_4", 2, 0, 4, 1),
])
def test_current_rules_score_winning_runs_and_full_boundaries(code, target, bat_runs, extras, legal):
    a, b = teams()
    plan = tuple(b.batting_order[i % 5] for i in range(20))
    innings = play_innings("A", "B", a.batting_order, plan, script(code), target=target, score_to_target=True)
    last = innings.deliveries[-1]
    assert (innings.end, innings.runs, innings.legal_balls) == (End.TARGET, bat_runs + extras, legal)
    assert (last.bat_runs, last.extras) == (bat_runs, extras)


def test_all_out_and_runout_on_free_hit():
    a, b = teams()
    plan = tuple(b.batting_order[i % 5] for i in range(20))
    innings = play_innings("A", "B", a.batting_order, plan, script("no_ball_0", "run_out", *(["wicket"] * 9)))
    assert (innings.runs, innings.wickets, innings.legal_balls, innings.end) == (1, 10, 10, End.ALL_OUT)
    assert innings.deliveries[1].dismissed == "A0"
    assert innings.deliveries[1].free_hit
    assert len({ball.dismissed for ball in innings.deliveries if ball.dismissed}) == 10


def test_quota_and_consecutive_overs():
    a, _ = teams()
    with pytest.raises(ValueError, match="four overs"):
        Lineup(a.name, a.batting_order, ("A0",) * 20).validate()
    with pytest.raises(ValueError, match="consecutive"):
        Lineup(a.name, a.batting_order, tuple(f"A{i}" for i in range(5) for _ in range(4))).validate()
    with pytest.raises(ValueError, match="distinct"):
        Lineup(a.name, (a.batting_order[0],) * 11, a.over_plan).validate()


def test_repeated_super_over_reverses_order_and_excludes_players():
    a, b = teams()
    sampler = script(*chain(
        repeat("bat_0", 240), ["wicket"] * 4,
        ["bat_1", *repeat("bat_0", 5)], ["bat_2"],
    ))
    match = play_match(a, b, sampler)
    assert (match.winner, match.result) == ("B", "super_over")
    first, second = match.super_overs
    assert [first[0].batting_team, second[0].batting_team] == ["B", "A"]
    assert first[0].wickets == first[1].wickets == 2
    assert {ball.dismissed for ball in first[0].deliveries} == {"B0", "B2"}
    assert {ball.dismissed for ball in first[1].deliveries} == {"A0", "A2"}
    assert second[0].deliveries[0].striker == "A1"
    assert second[1].deliveries[0].striker == "B1"
    assert first[0].deliveries[0].bowler != second[1].deliveries[0].bowler
    assert first[1].deliveries[0].bowler != second[0].deliveries[0].bowler


def test_tie_is_bounded():
    a, b = teams()
    result = play_match(a, b, lambda *_: OUTCOME["bat_0"])
    assert result.winner is None
    assert result.result == "tie"
    assert len(result.super_overs) == 5


def test_seeded_replay_and_accounting():
    a, b = teams()
    baseline = a.batting_order[0].batting
    result = simulate(a, b, baseline, 125)
    assert result == simulate(a, b, baseline, 125)
    assert result != simulate(a, b, baseline, 126)
    for innings in result.innings:
        assert innings.runs == sum(ball.bat_runs + ball.extras for ball in innings.deliveries)
        assert innings.wickets == sum(ball.dismissed is not None for ball in innings.deliveries)
        assert innings.legal_balls == sum(ball.legal for ball in innings.deliveries) <= 120
        assert max(Counter(ball.bowler for ball in innings.deliveries if ball.legal).values()) <= 24
        assert [ball.index for ball in innings.deliveries] == list(range(1, len(innings.deliveries) + 1))
