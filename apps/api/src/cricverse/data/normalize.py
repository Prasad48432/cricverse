from collections import Counter, defaultdict

from cricverse.simulation.outcomes import BATTER_BOWLER_OUTCOMES, OUTCOME_INDEX, phase_for

CREDITED = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}
NON_DISMISSALS = {"retired hurt", "retired not out"}


def outcome_code(ball: dict) -> str | None:
    runs, extras = ball["runs"]["batter"], ball.get("extras", {})
    wickets = ball.get("wickets", [])
    if wickets:
        if len(wickets) != 1 or extras or ball["runs"]["total"]:
            return None
        wicket = wickets[0]
        if wicket["kind"] in NON_DISMISSALS:
            return f"bat_{runs}"
        if wicket["player_out"] != ball["batter"]:
            return None
        if wicket["kind"] == "run out":
            return "run_out"
        return "wicket" if wicket["kind"] in CREDITED else None
    if not extras:
        return f"bat_{runs}"
    if len(extras) != 1:
        return None
    extra, amount = next(iter(extras.items()))
    if extra == "noballs" and amount == 1:
        return f"no_ball_{runs}"
    kinds = {"wides": "wide", "byes": "bye", "legbyes": "leg_bye"}
    return f"{kinds[extra]}_{amount}" if extra in kinds and not runs else None


def normalize(matches, format_name: str):
    rows = []
    appearances = Counter()
    pools = defaultdict(Counter)
    aliases = defaultdict(Counter)
    coverage = Counter()
    roles = defaultdict(Counter)
    yearly_roles = defaultdict(Counter)
    yearly_teams = defaultdict(Counter)
    position_outcomes = defaultdict(Counter)
    matchups = defaultdict(Counter)
    year_matches = Counter()
    for match_id, match in matches:
        info = match["info"]
        gender = info["gender"]
        year = int(info["dates"][0][:4])
        first_year = year // 5 * 5
        period = str(info["season"]) if format_name == "ipl" else f"{first_year}-{first_year + 4}"
        registry = info["registry"]["people"]

        def player_id(name: str) -> str:
            if not registry.get(name):
                raise ValueError(f"Missing Cricsheet identity for {name} in match {match_id}")
            return registry[name]

        coverage[gender, period] += 1
        for club, names in info["players"].items():
            for name in sorted(set(names)):
                ident = player_id(name)
                aliases[ident][name] += 1
                pools[gender, period, club][ident] += 1
                appearances[gender, period, ident] += 1
                year_matches[gender, year, ident] += 1
                yearly_teams[gender, year, ident][club] += 1
        for innings in match["innings"]:
            if innings.get("super_over") or innings.get("forfeited"):
                continue
            batting_order = {}
            bowlers = set()
            for over in innings["overs"]:
                phase = phase_for(format_name, over["over"])
                for ball in over["deliveries"]:
                    batter = player_id(ball["batter"])
                    bowler = player_id(ball["bowler"])
                    bowlers.add(bowler)
                    for name in (ball["batter"], ball["non_striker"]):
                        ident = player_id(name)
                        if ident not in batting_order:
                            batting_order[ident] = len(batting_order) + 1
                    extras, runs = ball.get("extras", {}), ball["runs"]["batter"]
                    legal = not ("noballs" in extras or "wides" in extras)
                    faced = "wides" not in extras
                    charged = runs + extras.get("wides", 0) + extras.get("noballs", 0)
                    outs = [
                        (player_id(w["player_out"]), w["kind"])
                        for w in ball.get("wickets", []) if w["kind"] not in NON_DISMISSALS
                    ]
                    code = outcome_code(ball)
                    outcome = OUTCOME_INDEX.get(code, -1)
                    if outcome >= 0:
                        position = batting_order[batter]
                        band = "tail" if position >= 9 else "lower" if position >= 7 else "top"
                        position_outcomes[gender, phase, band][outcome] += 1
                        if outcome in BATTER_BOWLER_OUTCOMES:
                            matchups[gender, period, year, batter, bowler, phase][outcome] += 1
                    batter_dismissals = sum(ident == batter for ident, _ in outs)
                    bowler_wickets = sum(kind in CREDITED for _, kind in outs)
                    common = (gender, period, year, phase)
                    rows.append((*common, batter, "bat", outcome, runs, int(faced), batter_dismissals))
                    rows.append((*common, bowler, "bowl", outcome, charged, int(legal), bowler_wickets))
                    for ident, _ in outs:
                        if ident != batter:
                            rows.append((*common, ident, "bat", -1, 0, 0, 1))
                    for wicket in ball.get("wickets", []):
                        if wicket["kind"] == "stumped" and len(wicket.get("fielders", [])) == 1:
                            fielder = wicket["fielders"][0]
                            if not fielder.get("substitute"):
                                ident = player_id(fielder["name"])
                                roles[gender, period, ident]["stumpings"] += 1
                                yearly_roles[gender, year, ident]["stumpings"] += 1
            for ident in bowlers:
                roles[gender, period, ident]["bowling_innings"] += 1
                yearly_roles[gender, year, ident]["bowling_innings"] += 1
            for ident, position in batting_order.items():
                for evidence in (roles[gender, period, ident], yearly_roles[gender, year, ident]):
                    evidence["batting_innings"] += 1
                    evidence["opening_innings"] += int(position <= 2)
                    evidence["middle_innings"] += int(3 <= position <= 7)
                    evidence[f"position_{position}"] += 1
    return (rows, appearances, pools, aliases, coverage, roles, year_matches, yearly_roles,
            yearly_teams, position_outcomes, matchups)
