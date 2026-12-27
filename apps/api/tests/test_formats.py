from collections import Counter
from dataclasses import replace
from itertools import chain, repeat

from cricverse.simulation.formats import TEST_OVERS, play_test
from cricverse.simulation.ipl import End, play_match

from test_ipl import OUTCOME, script, teams


def sized(overs):
    return tuple(replace(team, over_plan=tuple(team.over_plan[i % 5] for i in range(overs)))
                 for team in teams())


def test_odi_has_50_overs_a_ten_over_quota_and_tie_break():
    a, b = sized(50)
    game = play_match(a, b, lambda *_: OUTCOME["bat_0"], format_name="odi", overs=50, quota=10,
                      rules_version="odi-1")
    assert game.rules_version == "odi-1"
    assert game.result == "tie" and len(game.super_overs) == 5
    for innings in game.innings:
        assert innings.legal_balls == 300
        assert set(Counter(ball.bowler for ball in innings.deliveries).values()) == {60}


def test_test_declaration_follow_on_and_innings_win():
    a, b = sized(TEST_OVERS)
    sampler = script(*chain(repeat("bat_2", 200), repeat("bat_0", 160), repeat("wicket", 20)))
    result = play_test(a, b, sampler, tactics=("attack", "balanced"))
    assert [innings.batting_team for innings in result.innings] == ["A", "B", "B"]
    assert result.innings[0].end == End.DECLARED
    assert (result.winner, result.result, result.margin) == ("A", "innings", 400)


def test_test_clock_can_draw_and_no_free_hit_applies():
    a, b = sized(TEST_OVERS)
    result = play_test(a, b, script("no_ball_0", *repeat("bat_0", 11)), time_budget=12)
    assert (result.winner, result.result) == (None, "draw")
    assert result.innings[0].end == End.TIME
    assert result.innings[0].legal_balls == 11
    assert not result.innings[0].deliveries[1].free_hit
