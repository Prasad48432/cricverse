from bisect import bisect_right
from collections import Counter
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from enum import StrEnum
from functools import lru_cache
from itertools import accumulate
from math import isclose, isfinite
from typing import Literal

from numpy.random import PCG64

from .outcomes import OUTCOMES, OUTCOME_INDEX, PHASES, Outcome, Phase, phase_for

RULES_VERSION = "ipl-1"
OVERS = 20
BOWLER_LIMIT = 4
MAX_SUPER_OVERS = 5
Distribution = tuple[float, ...]


class End(StrEnum):
    OVERS = "overs"
    ALL_OUT = "all_out"
    TARGET = "target"
    DECLARED = "declared"
    TIME = "time"


@dataclass(frozen=True)
class Player:
    id: str
    name: str
    batting: Mapping[Phase, Distribution]
    bowling: Mapping[Phase, Distribution]
    period: str | None = None
    bowling_baseline: Mapping[Phase, Distribution] | None = None
    prime: bool = False


@dataclass(frozen=True)
class Lineup:
    name: str
    batting_order: tuple[Player, ...]
    over_plan: tuple[str, ...]

    def validate(self, overs: int = OVERS, quota: int | None = BOWLER_LIMIT) -> None:
        ids = {player.id for player in self.batting_order}
        if len(self.batting_order) != 11 or len(ids) != 11:
            raise ValueError("A lineup needs 11 distinct players")
        if len(self.over_plan) != overs or not set(self.over_plan) <= ids:
            raise ValueError("The plan must allocate every over to a player in the XI")
        if quota is not None and max(Counter(self.over_plan).values()) > quota:
            raise ValueError(f"A bowler may bowl at most {'four' if quota == 4 else quota} overs")
        if any(a == b for a, b in zip(self.over_plan, self.over_plan[1:])):
            raise ValueError("A bowler may not bowl consecutive overs")


@dataclass(frozen=True)
class Delivery:
    index: int
    over: int
    legal_balls: int
    striker: str
    bowler: str
    outcome: str
    bat_runs: int
    extras: int
    extra_kind: str | None
    legal: bool
    free_hit: bool
    dismissed: str | None
    wicket_kind: str | None
    runs: int
    wickets: int
    non_striker: str = ""


@dataclass(frozen=True)
class Innings:
    batting_team: str
    bowling_team: str
    runs: int
    wickets: int
    legal_balls: int
    target: int | None
    end: End
    deliveries: tuple[Delivery, ...]
    clock_used: int = 0


@dataclass(frozen=True)
class Match:
    rules_version: str
    innings: tuple[Innings, ...]
    super_overs: tuple[tuple[Innings, Innings], ...]
    winner: str | None
    result: Literal["runs", "wickets", "super_over", "tie", "draw", "innings"]
    margin: int | None


Sampler = Callable[[Player, Player, Phase, bool], Outcome]
DeliveryWeights = Callable[[Player, Player, Phase], Distribution]


def make_sampler(baseline: Mapping[Phase, Distribution], seed: int, *, observed_roles: bool = False,
                 weight_model: DeliveryWeights | None = None) -> Sampler:
    rng = PCG64(seed)

    def validate(distribution: Distribution) -> None:
        if (len(distribution) != len(OUTCOMES)
                or any(not isfinite(p) or p <= 0 for p in distribution)
                or not isclose(sum(distribution), 1.0)):
            raise ValueError("Expected a complete, positive outcome distribution")

    if set(baseline) != set(PHASES):
        raise ValueError("Expected an outcome baseline for every phase")
    for distribution in baseline.values():
        validate(distribution)

    @lru_cache(maxsize=4096)
    def historical_weights(bat: Distribution, bowl: Distribution, phase: Phase) -> Distribution:
        validate(bat)
        validate(bowl)
        return tuple(
            bat[i] * (bowl[i] / baseline[phase][i]) ** 0.55 if observed_roles else
            (bat[i] * bowl[i] * baseline[phase][i]) ** (1 / 3)
            for i in range(len(OUTCOMES))
        )

    @lru_cache(maxsize=4096)
    def cumulative(weights: Distribution, free_hit: bool) -> tuple[float, ...]:
        return tuple(accumulate(0.0 if free_hit and outcome.wicket == "bowler" else weight
                                for outcome, weight in zip(OUTCOMES, weights, strict=True)))

    def sample(batter: Player, bowler: Player, phase: Phase, free_hit: bool) -> Outcome:
        weights = (weight_model(batter, bowler, phase) if weight_model else
                   historical_weights(batter.batting[phase], bowler.bowling[phase], phase))
        cdf = cumulative(weights, free_hit)
        draw = (int(rng.random_raw()) >> 11) * (2 ** -53)
        return OUTCOMES[min(bisect_right(cdf, draw * cdf[-1]), len(OUTCOMES) - 1)]

    return sample


def winning_delivery(outcome: Outcome, needed: int) -> Outcome:
    if outcome.bat_runs + outcome.extras <= needed:
        return outcome
    if needed == 1 and outcome.extra_kind in ("wide", "no_ball"):
        code = "wide_1" if outcome.extra_kind == "wide" else "no_ball_0"
    elif outcome.bat_runs in (4, 6) or (
        outcome.extra_kind in ("bye", "leg_bye") and outcome.extras == 4
    ) or (outcome.extra_kind == "wide" and outcome.extras == 5):
        return outcome
    elif outcome.extra_kind == "no_ball":
        code = f"no_ball_{needed - 1}"
    else:
        code = f"{outcome.extra_kind or 'bat'}_{needed}"
    return OUTCOMES[OUTCOME_INDEX[code]]


def play_innings(
    batting_team: str,
    bowling_team: str,
    order: tuple[Player, ...],
    over_plan: tuple[Player, ...],
    sampler: Sampler,
    *,
    target: int | None = None,
    super_over: bool = False,
    format_name: str = "ipl",
    overs: int = OVERS,
    time_budget: int | None = None,
    declare: Callable[[int, int, int], bool] | None = None,
    score_to_target: bool = False,
) -> Innings:
    if (len(order), len(over_plan)) != ((3, 1) if super_over else (11, overs)):
        raise ValueError("Unexpected innings configuration")
    deliveries: list[Delivery] = []
    runs = wickets = legal_balls = 0
    striker, partner = 0, 1
    free_hit = False
    end = End.OVERS
    clock = 0
    while legal_balls < len(over_plan) * 6:
        if len(deliveries) == len(over_plan) * 60:
            raise RuntimeError("The innings exceeded the delivery safety limit")
        over = legal_balls // 6
        batter, bowler = order[striker], over_plan[over]
        phase = "death" if super_over else phase_for(format_name, over)
        outcome = sampler(batter, bowler, phase, free_hit)
        if score_to_target and target is not None:
            outcome = winning_delivery(outcome, target - runs)
        wicket = None if free_hit and outcome.wicket == "bowler" else outcome.wicket
        runs += outcome.bat_runs + outcome.extras
        legal_balls += int(outcome.legal)
        wickets += int(wicket is not None)
        clock += 1 + (4 if wicket else 0)
        deliveries.append(Delivery(
            len(deliveries) + 1, over, legal_balls, batter.id, bowler.id, outcome.code,
            outcome.bat_runs, outcome.extras, outcome.extra_kind, outcome.legal, free_hit,
            batter.id if wicket else None, wicket, runs, wickets, order[partner].id,
        ))
        if target is not None and runs >= target:
            end = End.TARGET
            break
        if wickets == len(order) - 1:
            end = End.ALL_OUT
            break
        if time_budget is not None and clock >= time_budget:
            end = End.TIME
            break
        if declare and outcome.legal and legal_balls % 6 == 0 and declare(runs, legal_balls, clock):
            end = End.DECLARED
            break
        if wicket:
            striker = wickets + 1
        if outcome.completed_runs % 2:
            striker, partner = partner, striker
        if outcome.legal and legal_balls % 6 == 0:
            striker, partner = partner, striker
        free_hit = format_name != "test" and (outcome.extra_kind == "no_ball" or (free_hit and not outcome.legal))
    return Innings(batting_team, bowling_team, runs, wickets, legal_balls, target, end, tuple(deliveries), clock)


def simulate(first: Lineup, second: Lineup, baseline: Mapping[Phase, Distribution], seed: int) -> Match:
    return play_match(first, second, make_sampler(baseline, seed))


def play_match(
    first: Lineup, second: Lineup, sampler: Sampler, *,
    format_name: str = "ipl", overs: int = OVERS, quota: int = BOWLER_LIMIT,
    rules_version: str = RULES_VERSION, tie_break: bool = True, matchup_tactics: bool = False,
    score_to_target: bool = False,
) -> Match:
    first.validate(overs, quota)
    second.validate(overs, quota)
    if first.name == second.name:
        raise ValueError("Each team must have a distinct name")
    players = {
        team.name: {player.id: player for player in team.batting_order}
        for team in (first, second)
    }

    def regulation(batting: Lineup, bowling: Lineup, target: int | None = None) -> Innings:
        plan = tuple(players[bowling.name][player_id] for player_id in bowling.over_plan)
        return play_innings(
            batting.name, bowling.name, batting.batting_order, plan, sampler,
            target=target, format_name=format_name, overs=overs, score_to_target=score_to_target,
        )

    opening = regulation(first, second)
    chase = regulation(second, first, opening.runs + 1)
    innings = (opening, chase)
    if chase.runs > opening.runs:
        return Match(rules_version, innings, (), second.name, "wickets", 10 - chase.wickets)
    if chase.runs < opening.runs:
        return Match(rules_version, innings, (), first.name, "runs", opening.runs - chase.runs)
    if not tie_break:
        return Match(rules_version, innings, (), None, "tie", None)

    rounds: list[tuple[Innings, Innings]] = []
    excluded: dict[str, set[str]] = {first.name: set(), second.name: set()}
    last_bowler: dict[str, str] = {}
    batting, bowling = second, first

    def death_value(player: Player, *, batter: bool) -> float:
        weights = (player.batting if batter else player.bowling)["death"]
        return sum(
            weight * (outcome.bat_runs - 6 * (outcome.wicket is not None) if batter else
                      6 * (outcome.wicket == "bowler") - outcome.bowler_runs)
            for weight, outcome in zip(weights, OUTCOMES, strict=True)
        )

    for _ in range(MAX_SUPER_OVERS):
        eligible, selected = {}, {}
        for team in (batting, bowling):
            batters = [player for player in team.batting_order if player.id not in excluded[team.name]]
            bowlers = [player_id for player_id in dict.fromkeys(team.over_plan)
                       if player_id != last_bowler.get(team.name)]
            if matchup_tactics:
                batters.sort(key=lambda player: -death_value(player, batter=True))
                bowlers.sort(key=lambda player_id: -death_value(players[team.name][player_id], batter=False))
            eligible[team.name] = tuple(batters[:3])
            selected[team.name] = bowlers[0]
        if any(len(order) < 3 for order in eligible.values()):
            break
        first_over = play_innings(
            batting.name, bowling.name, eligible[batting.name],
            (players[bowling.name][selected[bowling.name]],), sampler, super_over=True,
        )
        second_over = play_innings(
            bowling.name, batting.name, eligible[bowling.name],
            (players[batting.name][selected[batting.name]],), sampler,
            target=first_over.runs + 1, super_over=True, score_to_target=score_to_target,
        )
        rounds.append((first_over, second_over))
        if first_over.runs != second_over.runs:
            winner = batting.name if first_over.runs > second_over.runs else bowling.name
            return Match(rules_version, innings, tuple(rounds), winner, "super_over", None)
        for over in (first_over, second_over):
            excluded[over.batting_team].update(ball.dismissed for ball in over.deliveries if ball.dismissed)
        last_bowler = selected
        batting, bowling = bowling, batting
    return Match(rules_version, innings, tuple(rounds), None, "tie", None)
