from collections.abc import Mapping

from .ipl import DeliveryWeights, Distribution, End, Innings, Lineup, Match, Sampler, make_sampler, play_innings, play_match
from .outcomes import Phase

TEST_OVERS = 450
TEST_TIME = TEST_OVERS * 6
LIMITED = {"ipl": (20, 4, "ipl-1", True), "t20i": (20, 4, "t20i-1", True), "odi": (50, 10, "odi-1", True)}


def simulate_format(
    format_name: str, teams: tuple[Lineup, Lineup],
    baseline: Mapping[Phase, Distribution], seed: int,
    tactics: tuple[str, str] = ("balanced", "balanced"),
    *, observed_roles: bool = False, weight_model: DeliveryWeights | None = None, score_to_target: bool = False,
) -> Match:
    sampler = make_sampler(baseline, seed, observed_roles=observed_roles, weight_model=weight_model)
    version = f"{format_name}-{4 if score_to_target else 3 if weight_model else 2 if observed_roles else 1}"
    if format_name == "test":
        return play_test(*teams, sampler, tactics=tactics, rules_version=version, score_to_target=score_to_target)
    overs, quota, _, tie_break = LIMITED[format_name]
    return play_match(*teams, sampler, format_name=format_name, overs=overs, quota=quota,
                      rules_version=version, matchup_tactics=weight_model is not None, tie_break=tie_break,
                      score_to_target=score_to_target)


def play_test(
    first: Lineup, second: Lineup, sampler: Sampler, *,
    tactics: tuple[str, str] = ("balanced", "balanced"), time_budget: int = TEST_TIME,
    rules_version: str = "test-1",
    score_to_target: bool = False,
) -> Match:
    teams = (first, second)
    for team in teams:
        team.validate(TEST_OVERS, None)
    if first.name == second.name or time_budget <= 0:
        raise ValueError("A Test match requires distinct teams and a positive clock")
    plans = []
    for team in teams:
        players = {player.id: player for player in team.batting_order}
        plans.append(tuple(players[ident] for ident in team.over_plan))
    innings: list[Innings] = []
    totals = [0, 0]
    batting_order = [0, 1, 0, 1]
    remaining = time_budget

    def finish(result, winning_seat=None, margin=None):
        winner = teams[winning_seat].name if winning_seat is not None else None
        return Match(rules_version, tuple(innings), (), winner, result, margin)

    for number in range(4):
        seat = batting_order[number]
        other = 1 - seat
        if remaining <= 0:
            return finish("draw")
        target = totals[other] - totals[seat] + 1 if number == 3 else None
        thresholds = {"attack": (400, 320), "balanced": (450, 365), "contain": (500, 415)}
        first_total, lead = thresholds[tactics[seat]]

        def declaration(runs: int, legal_balls: int, elapsed: int) -> bool:
            if remaining - elapsed < 420:
                return False
            if number < 2:
                return runs >= first_total and legal_balls >= 360
            return totals[seat] + runs - totals[other] >= lead

        innings.append(play_innings(
            teams[seat].name, teams[other].name, teams[seat].batting_order,
            plans[other], sampler, target=target, format_name="test", overs=TEST_OVERS,
            time_budget=remaining, declare=declaration if number < 3 else None, score_to_target=score_to_target,
        ))
        current = innings[-1]
        totals[seat] += current.runs
        remaining -= current.clock_used + 12
        if current.end == End.TARGET:
            return finish("wickets", seat, 10 - current.wickets)
        if current.end in (End.TIME, End.OVERS):
            return finish("draw")
        if number == 1 and totals[0] - totals[1] >= 200 and tactics[0] != "contain":
            batting_order[2:] = [1, 0]
        if number == 2 and totals[seat] < totals[other]:
            return finish("innings", other, totals[other] - totals[seat])
        if number == 3:
            margin = totals[other] - totals[seat]
            return finish("runs", other, margin) if margin else finish("tie")
    raise AssertionError("A Test match has at most four innings")
