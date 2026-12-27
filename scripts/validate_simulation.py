"""Compare two IPL catalog versions on fixed historical XIs and paired match seeds."""

import argparse
from collections import Counter, defaultdict
from dataclasses import replace
from functools import lru_cache
from heapq import nlargest
from math import log
from pathlib import Path
from statistics import mean, pstdev
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from cricverse.data.catalog import build_catalog, load_catalog
from cricverse.data.normalize import outcome_code
from cricverse.data.source import SOURCES, read_matches
from cricverse.draft_catalog import DraftCatalog
from cricverse.draft_match import make_lineup, player_for_card, recommended
from cricverse.simulation.formats import simulate_format
from cricverse.simulation.neutral import neutral_weights
from cricverse.simulation.outcomes import BATTER_BOWLER_OUTCOMES, OUTCOME_INDEX, phase_for

SANDEEP = "ce820073"
FIXTURES = (
    ("2017", "Kings XI Punjab", "Mumbai Indians"),
    ("2020/21", "Sunrisers Hyderabad", "Mumbai Indians"),
    ("2023", "Rajasthan Royals", "Chennai Super Kings"),
    ("2025", "Rajasthan Royals", "Royal Challengers Bengaluru"),
)


def fixtures(archive, old, new):
    observed = defaultdict(list)
    chosen = {}
    for match_id, match in read_matches(archive, "ipl"):
        info = match["info"]
        period = str(info["season"])
        teams = info["teams"]
        openings = match["innings"][0:1]
        if openings and len(openings[0]["overs"]) == 20 and not info["outcome"].get("method"):
            balls = [ball for over in openings[0]["overs"] for ball in over["deliveries"]]
            observed[period].append((sum(ball["runs"]["total"] for ball in balls),
                                     sum(len(ball.get("wickets", ())) for ball in balls)))
        key = next((item for item in FIXTURES if item[0] == period and set(item[1:]) == set(teams)), None)
        if key is None or key in chosen:
            continue
        people = info["registry"]["people"]
        ids = [[people[name] for name in info["players"][team][:11]] for team in key[1:]]
        if SANDEEP not in ids[0]:
            continue
        try:
            squads = [
                [[catalog.cards[team, period, ident] for ident in roster] for team, roster in zip(key[1:], ids)]
                for catalog in (old, new)
            ]
            lineups = [tuple(make_lineup(team, roster, recommended(roster), "ipl", neutral_pitch=catalog.neutral_pitch)
                             for team, roster in zip(key[1:], pair))
                       for catalog, pair in zip((old, new), squads, strict=True)]
        except (ValueError, KeyError):
            continue
        chosen[key] = (match_id, lineups, {card.id: card for roster in squads[1] for card in roster})
    if missing := set(FIXTURES) - chosen.keys():
        raise ValueError(f"No historical XI suitable for both versions: {missing}")
    return chosen, observed


def summarize(values):
    ordered = sorted(values)
    return f"{mean(values):.2f} ± {pstdev(values):.2f} (p10/p50/p90: " + "/".join(
        f"{ordered[int((len(ordered) - 1) * fraction)]:.1f}" for fraction in (0.1, 0.5, 0.9)
    ) + ")"


def compare_formats(directory, samples):
    for name in ("test", "odi", "t20i"):
        catalog = DraftCatalog(load_catalog(directory / f"{name}.json"))
        matchups = {}
        archive = directory / "cache" / SOURCES[name]
        if not archive.exists():
            archive = directory / "cache" / f"{name}-mirror.zip"
        recent = nlargest(150, read_matches(archive, name), key=lambda row: row[1]["info"]["dates"][0])
        for match_id, match in recent:
            info = match["info"]
            if info["gender"] != "male":
                continue
            names = tuple(info["teams"])
            key = frozenset(names)
            if key in matchups:
                continue
            year = int(info["dates"][0][:4]) // 5 * 5
            period = f"{year}-{year + 4}"
            registry = info["registry"]["people"]
            try:
                squads = [[catalog.cards[team, period, registry[player]] for player in info["players"][team][:11]]
                          for team in names]
                lineups = tuple(make_lineup(team, roster, recommended(roster), name, neutral_pitch=catalog.neutral_pitch)
                                for team, roster in zip(names, squads))
            except (KeyError, ValueError):
                continue
            matchups[key] = (match_id, lineups)
            if len(matchups) == 3:
                break
        if not matchups:
            raise ValueError(f"No historical XIs found for {name}")
        totals, wickets, outcomes = [], [], Counter()
        model = neutral_weights(catalog.baseline, catalog.period_baselines, catalog.matchups) if catalog.neutral_pitch else None
        for match_id, teams in matchups.values():
            print(f"{name} {teams[0].name} v {teams[1].name} [{match_id}]")
            for seed in range(samples):
                result = simulate_format(name, teams if seed % 2 == 0 else teams[::-1], catalog.baseline,
                                         seed, observed_roles=True, weight_model=model)
                totals.append(result.innings[0].runs)
                wickets.append(result.innings[0].wickets)
                outcomes[result.result] += 1
        print(f"{name} {len(totals)} matches. First innings runs {summarize(totals)}. "
              f"Wickets {summarize(wickets)}. Outcomes {dict(sorted(outcomes.items()))}.")


def run(old, new, archive, samples):
    chosen, observed = fixtures(archive, old, new)
    for (period, first, second), (match_id, lineups, _) in chosen.items():
        positions = [next(i for i, player in enumerate(pair[0].batting_order, 1) if player.id == SANDEEP) for pair in lineups]
        print(f"{period} {first} v {second} [{match_id}]. Sandeep order {positions[0]} → {positions[1]}.")
    history = [innings for period, *_ in FIXTURES for innings in observed[period]]
    print(f"Observed {len(history)} full first innings. Runs {summarize([item[0] for item in history])}. "
          f"Wickets {summarize([item[1] for item in history])}.")
    for version, catalog in enumerate((old, new)):
        by_role = defaultdict(list)
        totals, wickets, economy, strike_rates, sandeep = [], [], [], [], []
        outcomes = Counter()
        model = neutral_weights(catalog.baseline, catalog.period_baselines, catalog.matchups) if catalog.neutral_pitch else None
        for _, lineups, profiles in chosen.values():
            teams = lineups[version]
            for seed in range(samples):
                match = simulate_format("ipl", teams if seed % 2 == 0 else teams[::-1], catalog.baseline, seed,
                                        observed_roles=catalog.observed_roles, weight_model=model)
                totals.append(match.innings[0].runs)
                wickets.append(match.innings[0].wickets)
                winner = "first XI" if match.winner == teams[0].name else "second XI" if match.winner else "neither"
                outcomes[winner, match.result] += 1
                for innings in match.innings:
                    batting = defaultdict(lambda: [0, 0])
                    bowling = defaultdict(lambda: [0, 0])
                    for ball in innings.deliveries:
                        batting[ball.striker][0] += ball.bat_runs
                        batting[ball.striker][1] += ball.extra_kind != "wide"
                        bowling[ball.bowler][0] += ball.bat_runs + (ball.extras if ball.extra_kind in ("wide", "no_ball") else 0)
                        bowling[ball.bowler][1] += ball.legal
                    for ident, (runs, balls) in batting.items():
                        if balls:
                            by_role[profiles[ident].primary_role].append(runs)
                            strike_rates.append(100 * runs / balls)
                            if ident == SANDEEP:
                                sandeep.append(runs)
                    economy.extend(6 * runs / balls for runs, balls in bowling.values() if balls)
        print(f"\n{catalog.version} ({sum(outcomes.values())} matches)")
        for label, values in (("First innings totals", totals), ("First innings wickets", wickets),
                              ("Batting strike rate", strike_rates), ("Bowling economy", economy)):
            print(f"{label}: {summarize(values)}")
        for role, values in [*sorted(by_role.items()), ("Sandeep Sharma", sandeep)]:
            print(f"{role}: {len(values)} innings faced, runs {summarize(values)}. "
                  f"50+ {sum(runs >= 50 for runs in values)}, 80+ {sum(runs >= 80 for runs in values)}, max {max(values)}.")
        print(f"Outcomes: {dict(sorted(outcomes.items()))}")


def training_catalog(archive, format_name):
    with TemporaryDirectory() as work:
        training = Path(work) / "training.zip"
        with ZipFile(archive) as source, ZipFile(training, "w") as target:
            for name in source.namelist():
                if name.endswith(".json") and int(Path(name).stem) % 5:
                    target.writestr(name, source.read(name))
        return DraftCatalog(build_catalog(training, format_name))


def prime_calibration(archive, format_name):
    """Score observations against models trained on the other four fifths of the archive."""
    catalog = training_catalog(archive, format_name)
    baseline = neutral_weights(catalog.baseline, catalog.period_baselines, catalog.matchups)
    updated = neutral_weights(catalog.baseline, catalog.period_baselines, catalog.matchups, catalog.prime_matchups,
                              apply_prime_matchups=True)
    cards = {(period, player): card for (_, period, player), card in catalog.cards.items()}
    losses = [[], []]
    changed = matches = 0

    @lru_cache(maxsize=16384)
    def profile(period, ident, year, select_prime):
        card = cards.get((period, ident))
        if card is None:
            return None
        prime = catalog.prime_for(card) if select_prime else None
        if prime and not prime["start_year"] <= year <= prime["end_year"]:
            prime = None
        return player_for_card(replace(card, prime=prime))

    for match_id, match in read_matches(archive, format_name):
        info = match["info"]
        if int(match_id) % 5 or info["gender"] != "male":
            continue
        year = int(info["dates"][0][:4])
        first_year = year // 5 * 5
        period = str(info["season"]) if format_name == "ipl" else f"{first_year}-{first_year + 4}"
        people = info["registry"]["people"]
        matches += 1
        for innings in match["innings"]:
            if innings.get("super_over") or innings.get("forfeited"):
                continue
            for over in innings["overs"]:
                phase = phase_for(format_name, over["over"])
                for ball in over["deliveries"]:
                    outcome = OUTCOME_INDEX.get(outcome_code(ball))
                    if outcome not in BATTER_BOWLER_OUTCOMES:
                        continue
                    batter = profile(period, people[ball["batter"]], year, True)
                    bowler = profile(period, people[ball["bowler"]], year, True)
                    if not batter or not bowler or not (batter.prime or bowler.prime):
                        continue
                    previous, current = baseline(batter, bowler, phase), updated(batter, bowler, phase)
                    if previous == current:
                        continue
                    changed += 1
                    for weights, output in zip((previous, current), losses, strict=True):
                        total = sum(weights[index] for index in BATTER_BOWLER_OUTCOMES)
                        output.append(-log(weights[outcome] / total))
    if not changed:
        raise ValueError(f"No {format_name} deliveries with held-out Prime Time matchup evidence")
    print(f"{format_name}: {changed:,} eligible deliveries with matchup adjustments across {matches:,} withheld fixtures.")
    print(f"Conditional delivery log loss: {mean(losses[0]):.5f} without direct prime evidence, "
          f"{mean(losses[1]):.5f} with direct prime evidence.")


def held_out_ipl(archive, samples):
    """Rebuild the player and matchup profiles after withholding one in five match IDs."""
    catalog = training_catalog(archive, "ipl")
    model = neutral_weights(catalog.baseline, catalog.period_baselines, catalog.matchups)
    observed = []
    predictions = [[], []]
    withheld = 0
    for match_id, match in read_matches(archive, "ipl"):
        if int(match_id) % 5:
            continue
        withheld += 1
        info, innings = match["info"], match["innings"]
        winner = info["outcome"].get("winner")
        if not winner or len(innings) != 2 or info.get("overs") != 20 or info["outcome"].get("method"):
            continue
        first, second = (innings[index]["team"] for index in (0, 1))
        people = info["registry"]["people"]
        try:
            squads = [[catalog.cards[team, str(info["season"]), people[name]] for name in info["players"][team][:11]]
                      for team in (first, second)]
            setups = [recommended(squad) for squad in squads]
            teams = [
                tuple(make_lineup(team, squad, setup, "ipl", neutral_pitch=neutral)
                      for team, squad, setup in zip((first, second), squads, setups, strict=True))
                for neutral in (False, True)
            ]
        except (KeyError, ValueError):
            continue
        balls = [ball for over in innings[0]["overs"] for ball in over["deliveries"]]
        observed.append((sum(ball["runs"]["total"] for ball in balls),
                         sum(wicket["kind"] not in ("retired hurt", "retired not out")
                             for ball in balls for wicket in ball.get("wickets", ())), winner == first))
        for pair, weight_model, results in zip(teams, (None, model), predictions, strict=True):
            games = [simulate_format("ipl", pair, catalog.baseline, int(match_id) * samples + seed,
                                     observed_roles=True, weight_model=weight_model) for seed in range(samples)]
            results.append((mean(game.innings[0].runs for game in games),
                            mean(game.innings[0].wickets for game in games),
                            mean(0.5 if game.winner is None else game.winner == first for game in games)))
    if not observed:
        raise ValueError("No complete held-out IPL matches with two eligible XIs")
    print(f"Held-out IPL: {len(observed)} eligible fixtures of {withheld} withheld. {samples} seeds per fixture.")
    print(f"Observed first innings: {mean(row[0] for row in observed):.2f} runs, "
          f"{mean(row[1] for row in observed):.2f} wickets.")
    for label, rows in zip(("Previous", "Neutral"), predictions, strict=True):
        run_error = mean(abs(prediction[0] - actual[0]) for prediction, actual in zip(rows, observed, strict=True))
        brier = mean((prediction[2] - actual[2]) ** 2 for prediction, actual in zip(rows, observed, strict=True))
        print(f"{label}: {mean(row[0] for row in rows):.2f} runs, {mean(row[1] for row in rows):.2f} wickets. "
              f"First-innings runs MAE {run_error:.2f}. Win Brier score {brier:.3f}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--before", type=Path)
    parser.add_argument("--after", type=Path, default=Path("data/ipl.json"))
    parser.add_argument("--archive", type=Path, default=Path("data/cache/ipl-cricsheet-snapshot.zip"))
    parser.add_argument("--seeds", type=int, default=500)
    parser.add_argument("--international-data", type=Path)
    parser.add_argument("--held-out", action="store_true")
    parser.add_argument("--prime-calibration", choices=SOURCES)
    args = parser.parse_args()
    if args.prime_calibration:
        prime_calibration(args.archive, args.prime_calibration)
    elif args.held_out:
        held_out_ipl(args.archive, args.seeds)
    elif args.before:
        run(DraftCatalog(load_catalog(args.before)), DraftCatalog(load_catalog(args.after)), args.archive, args.seeds)
    elif not args.international_data:
        parser.error("Provide --before, --held-out, --prime-calibration or --international-data")
    if args.international_data:
        compare_formats(args.international_data, min(100, args.seeds))
