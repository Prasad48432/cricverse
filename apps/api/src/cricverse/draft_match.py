from collections import Counter, defaultdict
from statistics import mean

from pydantic import BaseModel, ConfigDict, Field

from .draft import Draft
from .draft_catalog import Card
from .simulation.formats import LIMITED, TEST_OVERS, simulate_format
from .simulation.ipl import Innings, Lineup, Player
from .simulation.neutral import PITCH, neutral_weights
from .simulation.outcomes import BATTER_BOWLER_OUTCOMES, OUTCOMES, OUTCOME_INDEX, phase_for
from typing import Literal


class LineupSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batting_order: list[str] = Field(min_length=11, max_length=11)
    captain: str
    keeper: str
    strategy: Literal["balanced", "attack", "contain"] = "balanced"


def expected(card: Card, side: str, weights: list[float], phase: str = "middle") -> float:
    return sum(a * b for a, b in zip(card.active["probabilities"][side][phase], weights, strict=True))


BAT_RUNS = [item.bat_runs for item in OUTCOMES]
BOWL_RUNS = [item.bowler_runs for item in OUTCOMES]
DISMISSALS = [int(item.wicket is not None) for item in OUTCOMES]
WICKETS = [int(item.wicket == "bowler") for item in OUTCOMES]


def batting_value(card: Card) -> float:
    return expected(card, "bat", BAT_RUNS) - 8 * expected(card, "bat", DISMISSALS)


def bowling_value(card: Card, wicket_weight: int = 8, phase: str = "middle") -> float:
    return wicket_weight * expected(card, "bowl", WICKETS, phase) - expected(card, "bowl", BOWL_RUNS, phase)


def historical_order(card: Card) -> tuple:
    position = card.active.get("batting_position")
    if position is None:
        position = {"bowler": 10, "all_rounder": 8}.get(card.primary_role, 5)
    return position, -batting_value(card), card.id


def player_for_card(card: Card) -> Player:
    probabilities = card.active["probabilities"]
    reference = card.active.get("bowling_baseline")
    return Player(
        card.id, card.profile["name"],
        {phase: tuple(weights) for phase, weights in probabilities["bat"].items()},
        {phase: tuple(weights) for phase, weights in probabilities["bowl"].items()},
        card.period if card.prime is None else None,
        {phase: tuple(weights) for phase, weights in reference.items()} if reference else None,
        card.prime is not None,
    )


def recommended(squad: list[Card]) -> LineupSelection:
    observed_roles = "primary_role" in squad[0].profile
    order = sorted(squad, key=historical_order if observed_roles else
                   lambda card: ("opener" not in card.roles, -batting_value(card), card.id))
    keeper = max((card for card in squad if "keeper" in card.roles),
                 key=lambda card: (not card.can_bowl, card.active.get("role_evidence", {}).get("stumpings", 0), card.rating))
    return LineupSelection(
        batting_order=[card.id for card in order], captain=max(squad, key=lambda card: card.rating).id,
        keeper=keeper.id,
    )


def comparison(draft: Draft) -> list[dict]:
    if not draft.complete:
        raise ValueError("Both playing XIs must be drafted first")
    result = []
    for squad in draft.squads:
        setup = recommended(squad)
        batters = sorted(squad, key=batting_value, reverse=True)[:7]
        bowlers = [card for card in squad if card.can_bowl and card.id != setup.keeper]
        result.append({
            "lineup": setup.model_dump(),
            "batting_strength": round(mean(expected(card, "bat", BAT_RUNS) for card in batters) * 100, 1),
            "bowling_strength": round(mean(expected(card, "bowl", BOWL_RUNS) for card in bowlers) * 6, 2),
            "batting_depth": sum(card.active["stats"]["bat"]["balls"] >= 30 for card in squad),
            "bowling_options": len(bowlers), "overall": round(mean(card.rating for card in squad), 1),
        })
    return result


def improve_phase_allocation(plan: list[str], bowlers: list[Card], format_name: str, wicket_weight: int) -> None:
    """Trade overs across phases or use a spare bowler with a better phase profile."""
    phases = [phase_for(format_name, over) for over in range(len(plan))]
    scores = {card.id: {phase: bowling_value(card, wicket_weight, phase) for phase in set(phases)}
              for card in bowlers}
    quota = LIMITED[format_name][1]
    used = Counter(plan)
    pairs = [(left, right) for right, phase in enumerate(phases) for left in range(right) if phases[left] != phase]

    def clashes(over: int, incoming: str, moved: int = -1) -> bool:
        return any(plan[neighbor] == incoming for neighbor in (over - 1, over + 1)
                   if 0 <= neighbor < len(plan) and neighbor != moved)

    while True:
        best_gain, best = 1e-8, None
        spare = [card.id for card in bowlers if used[card.id] < quota]
        for over, (current, phase) in enumerate(zip(plan, phases, strict=True)):
            for candidate in spare:
                gain = scores[candidate][phase] - scores[current][phase]
                if gain > best_gain and not clashes(over, candidate):
                    best_gain, best = gain, (over, None, candidate)
        for left, right in pairs:
            a, b = plan[left], plan[right]
            phase_a, phase_b = phases[left], phases[right]
            gain = scores[b][phase_a] + scores[a][phase_b] - scores[a][phase_a] - scores[b][phase_b]
            if gain > best_gain and not clashes(left, b, right) and not clashes(right, a, left):
                best_gain, best = gain, (left, right, b)
        if best is None:
            return
        over, swap, bowler = best
        if swap is None:
            used[plan[over]] -= 1
            used[bowler] += 1
        else:
            plan[swap] = plan[over]
        plan[over] = bowler


def make_lineup(name: str, squad: list[Card], selection: LineupSelection, format_name: str,
                *, neutral_pitch: bool = False) -> Lineup:
    by_id = {card.id: card for card in squad}
    if set(selection.batting_order) != set(by_id) or len(by_id) != 11:
        raise ValueError("Batting order must contain all 11 drafted players exactly once")
    if selection.captain not in by_id:
        raise ValueError("The captain must be in the playing XI")
    if selection.keeper not in by_id or "keeper" not in by_id[selection.keeper].roles:
        raise ValueError("Choose a wicketkeeper with historical keeping evidence")
    wicket_weight = {"balanced": 8, "attack": 13, "contain": 3}[selection.strategy]
    eligible_bowlers = sorted(
        (card for card in squad if card.can_bowl and card.id != selection.keeper),
        key=lambda card: (-bowling_value(card, wicket_weight), card.id),
    )
    bowlers = eligible_bowlers[:5]
    if len(bowlers) < 5:
        raise ValueError("The XI needs five bowling options in addition to the wicketkeeper")
    plan_overs = TEST_OVERS if format_name == "test" else LIMITED[format_name][0]
    if "primary_role" in squad[0].profile:
        available = []
        over_plan = []
        previous = None
        for over in range(plan_overs):
            if not available:
                available = bowlers.copy()
            phase = phase_for(format_name, over)
            bowler = max((card for card in available if card.id != previous),
                         key=lambda card: (bowling_value(card, wicket_weight, phase), card.id))
            available.remove(bowler)
            over_plan.append(bowler.id)
            previous = bowler.id
        if neutral_pitch and format_name != "test":
            improve_phase_allocation(over_plan, eligible_bowlers, format_name, wicket_weight)
        plan = tuple(over_plan)
    else:
        plan = tuple(bowlers[i % len(bowlers)].id for i in range(plan_overs))
    return Lineup(name, tuple(player_for_card(by_id[ident]) for ident in selection.batting_order), plan)


def scorecard(innings: Innings, lineup: Lineup, super_over: bool = False) -> dict:
    bat = {
        player.id: {"id": player.id, "runs": 0, "balls": 0, "fours": 0, "sixes": 0,
                    "out": False, "batted": False}
        for player in lineup.batting_order
    }
    bowl: dict = {}
    extras = defaultdict(int)
    for ball in innings.deliveries:
        bat[ball.non_striker]["batted"] = True
        batter = bat[ball.striker]
        batter["batted"] = True
        batter["runs"] += ball.bat_runs
        batter["balls"] += ball.extra_kind != "wide"
        batter["fours"] += ball.bat_runs == 4
        batter["sixes"] += ball.bat_runs == 6
        if ball.dismissed:
            bat[ball.dismissed]["out"] = True
        bowler = bowl.setdefault(ball.bowler, {"id": ball.bowler, "balls": 0, "runs": 0, "wickets": 0})
        bowler["balls"] += ball.legal
        bowler["runs"] += ball.bat_runs + (ball.extras if ball.extra_kind in ("wide", "no_ball") else 0)
        bowler["wickets"] += ball.wicket_kind == "bowler"
        if ball.extra_kind:
            extras[ball.extra_kind] += ball.extras
    return {
        "team": innings.batting_team, "batting": [row for row in bat.values() if row["batted"] or not super_over],
        "bowling": list(bowl.values()), "extras": dict(extras),
    }


WIN_REWARD = (40, 120)


def start_match(draft: Draft, selections: tuple[LineupSelection, LineupSelection] | None = None) -> dict:
    if not draft.complete:
        raise ValueError("Complete the draft before starting the match")
    if draft.result is not None:
        return draft.result
    if selections is None:
        selections = (recommended(draft.squads[0]), recommended(draft.squads[1]))
    elif draft.opponent == "cpu":
        selections = (selections[0], recommended(draft.squads[1]))
    teams = tuple(
        make_lineup(name, squad, selection, draft.catalog.format, neutral_pitch=draft.catalog.neutral_pitch)
        for name, squad, selection in zip(draft.names, draft.squads, selections, strict=True)
    )
    tactics = tuple(item.strategy for item in selections)
    if draft.seed & 1:
        teams_for_toss, tactics = teams[::-1], tactics[::-1]
    else:
        teams_for_toss = teams
    weights = None
    evidence = {}
    current_rules = draft.catalog.prime_matchups is not None
    if draft.catalog.neutral_pitch:
        weights = neutral_weights(draft.catalog.baseline, draft.catalog.period_baselines, draft.catalog.matchups,
                                  draft.catalog.prime_matchups, evidence=evidence if current_rules else None)
    match = simulate_format(draft.catalog.format, teams_for_toss, draft.catalog.baseline, draft.seed, tactics,
                            observed_roles=draft.catalog.observed_roles, weight_model=weights,
                            score_to_target=current_rules)
    by_team = {team.name: team for team in teams}
    scorecards = [scorecard(innings, by_team[innings.batting_team]) for innings in match.innings]
    super_cards = [
        scorecard(innings, by_team[innings.batting_team], super_over=True)
        for pair in match.super_overs for innings in pair
    ]
    runs, wickets = defaultdict(int), defaultdict(int)
    for card in scorecards:
        for batter in card["batting"]:
            runs[batter["id"]] += batter["runs"]
        for bowler in card["bowling"]:
            wickets[bowler["id"]] += bowler["wickets"]
    bats = sorted(runs, key=lambda ident: (-runs[ident], ident))[:3]
    bowls = sorted(wickets, key=lambda ident: (-wickets[ident], ident))[:3]
    impact = max(runs.keys() | wickets.keys(), key=lambda ident: (runs[ident] + 25 * wickets[ident], ident))
    rewards = []
    for name in draft.names[:1] if draft.opponent == "cpu" else draft.names:
        coins, xp = WIN_REWARD if match.winner == name else (20, 65) if match.winner else (30, 95)
        rewards.append({"team": name, "coins": coins, "xp": xp})
    draft.result = {
        "id": draft.id, "format": draft.catalog.format, "catalog_version": draft.catalog.version,
        **({"pitch": PITCH} if weights is not None else {}),
        "teams": [{"name": team.name, "lineup": selection.model_dump()} for team, selection in zip(teams, selections)],
        "players": {player.id: player.name for team in teams for player in team.batting_order},
        "match": match, "scorecards": [*scorecards, *super_cards], "player_of_match": impact,
        "top_batting": [{"id": ident, "runs": runs[ident]} for ident in bats],
        "top_bowling": [{"id": ident, "wickets": wickets[ident]} for ident in bowls],
        "rewards": rewards,
    }
    if current_rules:
        wicket_index = BATTER_BOWLER_OUTCOMES.index(OUTCOME_INDEX["wicket"])
        ordered = sorted(evidence.items(), key=lambda item: (-sum(item[1]), item[0]))
        draft.result["historical_matchups"] = {
            "samples": len(ordered),
            "deliveries": sum(sum(counts) for counts in evidence.values()),
            "leaders": [
                {"batter": batter, "bowler": bowler, "phase": phase, "deliveries": sum(counts),
                 "dismissals": counts[wicket_index]}
                for (batter, bowler, phase), counts in ordered[:5]
            ],
        }
    return draft.result
