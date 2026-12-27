from collections import Counter, defaultdict
from dataclasses import dataclass, field
from math import sqrt
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import polars as pl

from cricverse.simulation.outcomes import BATTER_BOWLER_OUTCOMES, OUTCOMES, PHASES
from .roles import classify

STAT_VERSION = "cricsheet-profiles-5"
PRIOR_BALLS = 120
PRIME_MIN_BALLS = 300
SIDES = ("bat", "bowl")
SCHEMA = ["gender", "period", "year", "phase", "player", "side", "outcome", "runs", "balls", "wickets"]
SIZE = len(OUTCOMES)


@dataclass
class Totals:
    runs: int = 0
    balls: int = 0
    wickets: int = 0
    outcomes: Counter = field(default_factory=Counter)

    def add(self, runs: int, balls: int, wickets: int, outcome: int, count: int) -> None:
        self.runs += runs
        self.balls += balls
        self.wickets += wickets
        if outcome >= 0:
            self.outcomes[outcome] += count

    def fold(self, other: "Totals") -> None:
        self.runs += other.runs
        self.balls += other.balls
        self.wickets += other.wickets
        self.outcomes.update(other.outcomes)

    def as_stats(self, side: str) -> dict:
        return {
            "runs": self.runs,
            "balls": self.balls,
            "wickets": self.wickets,
            "average": round(self.runs / self.wickets, 3) if self.wickets else None,
            "strike_rate": round(
                (100 * self.runs if side == "bat" else self.balls) /
                (self.balls if side == "bat" else self.wickets), 3,
            ) if (self.balls if side == "bat" else self.wickets) else None,
            **({"economy": round(6 * self.runs / self.balls, 3) if self.balls else None} if side == "bowl" else {}),
            "modeled_deliveries": self.outcomes.total(),
        }


def group_rows(rows: list[tuple]) -> list[tuple]:
    if not rows:
        raise ValueError("The archive has no regulation deliveries")
    with TemporaryDirectory() as work:
        staging = Path(work) / "deliveries.parquet"
        pl.DataFrame(rows, schema=SCHEMA, orient="row").write_parquet(staging)
        rows.clear()
        with duckdb.connect() as db:
            return db.execute("""
                SELECT gender, period, year, phase, player, side, outcome,
                       sum(runs), sum(balls), sum(wickets), count(*)
                FROM read_parquet(?)
                GROUP BY ALL ORDER BY ALL
                """, [str(staging)]).fetchall()


def smooth(counts: Counter, prior: list[float], strength: int = PRIOR_BALLS) -> list[float]:
    denominator = counts.total() + strength
    return [(counts[i] + strength * prior[i]) / denominator for i in range(SIZE)]


def value(side: str, probabilities: list[float]) -> float:
    return sum(
        p * (
            outcome.bat_runs - 8 * (outcome.wicket is not None) if side == "bat"
            else 8 * (outcome.wicket == "bowler") - outcome.bowler_runs
        )
        for p, outcome in zip(probabilities, OUTCOMES, strict=True)
    )


def build_profiles(rows, appearances, pools, aliases, coverage, roles, year_matches,
                   yearly_roles, yearly_teams, position_outcomes, matchups, *, format_name) -> dict:
    prime_minimum = 150 if format_name == "t20i" else PRIME_MIN_BALLS
    by_period = defaultdict(Totals)
    by_year = defaultdict(Totals)
    global_phase = defaultdict(Counter)
    period_phase = defaultdict(Counter)
    year_phase = defaultdict(Counter)
    periods = sorted({(gender, period) for gender, period in coverage})
    people = defaultdict(set)
    observed_years = defaultdict(set)
    for gender, period, year, phase, ident, side, outcome, runs, balls, wickets, count in group_rows(rows):
        by_period[gender, period, ident, side, phase].add(runs, balls, wickets, outcome, count)
        by_year[gender, year, ident, side, phase].add(runs, balls, wickets, outcome, count)
        people[gender].add(ident)
        observed_years[gender, ident].add(year)
        if side == "bowl" and outcome >= 0:
            global_phase[gender, phase][outcome] += count
            period_phase[gender, period, phase][outcome] += count
            year_phase[gender, year, phase][outcome] += count

    uniform = [1 / SIZE] * SIZE
    globals_ = {
        (gender, phase): smooth(global_phase[gender, phase], uniform, SIZE)
        for gender in people for phase in PHASES
    }
    baselines = {
        (gender, period): {
            phase: smooth(period_phase[gender, period, phase], globals_[gender, phase])
            for phase in PHASES
        }
        for gender, period in periods
    }
    careers = defaultdict(Counter)
    for (gender, _, ident), evidence in yearly_roles.items():
        careers[gender, ident].update(evidence)
    position_priors = {
        (gender, phase, band): smooth(position_outcomes[gender, phase, band], globals_[gender, phase], 30)
        for gender in people for phase in PHASES for band in ("top", "lower", "tail")
    }

    def assemble(gender, ident, evidence, get_totals, prior_for):
        distributions = {}
        deltas = {}
        stats = {}
        phase_totals = {side: {phase: get_totals(side, phase) for phase in PHASES} for side in SIDES}
        bat_balls, bowl_balls = (sum(total.balls for total in phase_totals[side].values()) for side in SIDES)
        attributes = classify(format_name, evidence, careers[gender, ident], bat_balls, bowl_balls)
        role = attributes["primary_role"]
        position = attributes["batting_position"] or {"bowler": 10, "all_rounder": 8}.get(role, 5)
        band = "tail" if position >= 9 else "lower" if position >= 7 else "top"
        for side in SIDES:
            combined = Totals()
            delta, mass = 0.0, 0
            phase_probabilities = {}
            for phase in PHASES:
                total = phase_totals[side][phase]
                combined.fold(total)
                prior = prior_for(phase)
                # Borrow across phases before falling back to the observed batting-position cohort.
                base = position_priors[gender, phase, band] if side == "bat" else prior
                neighboring = Counter()
                for other in PHASES:
                    if other != phase:
                        neighboring.update(phase_totals[side][other].outcomes)
                prior_strength = 100 if side == "bat" else PRIOR_BALLS
                neighboring_sample = neighboring.total()
                strength = min(45, neighboring_sample / 4)
                pooled = [(prior_strength * p + strength * neighboring[i] / max(1, neighboring_sample))
                          / (prior_strength + strength) for i, p in enumerate(base)]
                posterior = smooth(total.outcomes, pooled, prior_strength)
                phase_probabilities[phase] = posterior
                phase_sample = total.outcomes.total()
                delta += phase_sample * (value(side, posterior) - value(side, prior))
                mass += phase_sample
            distributions[side] = phase_probabilities
            stats[side] = combined.as_stats(side)
            deltas[side] = delta / mass if mass else 0.0
        sides = ("bat",) if role in ("batter", "keeper") else ("bowl",) if role == "bowler" else SIDES
        score = sum(deltas[side] for side in sides) / len(sides)
        return {
            "role": role, "era_value": round(score, 9), "stats": stats, **attributes,
            "role_evidence": dict(evidence),
            "confidence": {side: round(stat["modeled_deliveries"] / (stat["modeled_deliveries"] + PRIOR_BALLS), 3)
                           for side, stat in stats.items()},
            "probabilities": distributions,
        }

    names = {ident: min(counts, key=lambda name: (-counts[name], name)) for ident, counts in aliases.items()}
    prime = []
    for gender in sorted(people):
        for ident in sorted(people[gender]):
            years = sorted(observed_years[gender, ident])
            candidates = []
            for start in years:
                window = [year for year in years if start <= year <= start + 2]
                for length in range(1, len(window) + 1):
                    end = window[length - 1]
                    selected = window[:length]

                    def window_totals(side, phase):
                        total = Totals()
                        for year in selected:
                            total.fold(by_year.get((gender, year, ident, side, phase), Totals()))
                        return total

                    def window_prior(phase):
                        counts = Counter()
                        for year in range(start, end + 1):
                            counts.update(year_phase.get((gender, year, phase), Counter()))
                        return smooth(counts, globals_[gender, phase])

                    evidence = Counter()
                    teams = Counter()
                    for year in selected:
                        evidence.update(yearly_roles[gender, year, ident])
                        teams.update(yearly_teams[gender, year, ident])
                    profile = assemble(gender, ident, evidence, window_totals, window_prior)
                    role = profile["primary_role"]
                    bat, bowl = (profile["stats"][side]["balls"] for side in SIDES)
                    if ((role in ("batter", "keeper") and bat < prime_minimum)
                            or (role == "bowler" and bowl < prime_minimum)
                            or (role == "all_rounder" and min(bat, bowl) < prime_minimum)):
                        continue
                    profile["kit_team"] = min(teams, key=lambda team: (-teams[team], team)) if teams else None
                    profile["bowling_baseline"] = {phase: window_prior(phase) for phase in PHASES}
                    candidates.append((start, end, profile))
            if candidates and ident in names:
                start, end, profile = min(candidates, key=lambda item: (-item[2]["era_value"], item[0], item[1]))
                prime.append({
                    "gender": gender, "player_id": ident, "name": names[ident],
                    "start_year": start, "end_year": end,
                    "matches": sum(year_matches[gender, year, ident] for year in range(start, end + 1)),
                    **profile,
                })

    profiles = []
    cohort_values = defaultdict(list)
    for (gender, period, ident), matches in sorted(appearances.items()):
        profile = assemble(
            gender, ident, roles[gender, period, ident],
            lambda side, phase: by_period.get((gender, period, ident, side, phase), Totals()),
            lambda phase: baselines[gender, period][phase],
        )
        profiles.append({
            "gender": gender, "period": period, "player_id": ident,
            "name": names[ident], "matches": matches,
            **profile,
        })
        if sum(item["balls"] for item in profile["stats"].values()) > 0:
            cohort_values[gender, period, profile["role"]].append(profile["era_value"])
    for profile in profiles:
        key = (profile["gender"], profile["period"], profile["role"])
        cohort = cohort_values[key]
        if not cohort or not sum(stat["balls"] for stat in profile["stats"].values()):
            profile["rating"] = None
            continue
        mean = sum(cohort) / len(cohort)
        deviation = sqrt(sum((score - mean) ** 2 for score in cohort) / len(cohort))
        z = (profile["era_value"] - mean) / deviation if deviation else 0
        profile["rating"] = round(max(0, min(100, 50 + 15 * z)), 2)

    prime_windows = {(row["gender"], row["player_id"]): (row["start_year"], row["end_year"]) for row in prime}
    period_matchups = defaultdict(Counter)
    window_matchups = defaultdict(Counter)
    for (gender, period, year, batter, bowler, phase), counts in matchups.items():
        period_matchups[gender, period, batter, bowler, phase].update(counts)
        batting_window = prime_windows.get((gender, batter))
        bowling_window = prime_windows.get((gender, bowler))
        batting_prime = batting_window and batting_window[0] <= year <= batting_window[1]
        bowling_prime = bowling_window and bowling_window[0] <= year <= bowling_window[1]
        if batting_prime:
            window_matchups[gender, "prime", period, batter, bowler, phase].update(counts)
        if bowling_prime:
            window_matchups[gender, period, "prime", batter, bowler, phase].update(counts)
        if batting_prime and bowling_prime:
            window_matchups[gender, "prime", "prime", batter, bowler, phase].update(counts)

    return {
        "profiles": profiles,
        "primes": prime,
        "pools": [
            {
                "gender": gender, "period": period, "team": team,
                "members": dict(sorted(members.items())),
            }
            for (gender, period, team), members in sorted(pools.items())
        ],
        "coverage": [
            {"gender": gender, "period": period, "matches": count}
            for (gender, period), count in sorted(coverage.items())
        ],
        "baselines": [
            {"gender": gender, "period": period, "phases": phases}
            for (gender, period), phases in sorted(baselines.items())
        ],
        "matchups": [
            [gender, period, batter, bowler, phase, [counts[i] for i in BATTER_BOWLER_OUTCOMES]]
            for (gender, period, batter, bowler, phase), counts in sorted(period_matchups.items())
            if counts.total() >= 18
        ],
        "prime_matchups": [
            [gender, batting_period, bowling_period, batter, bowler, phase, [counts[i] for i in BATTER_BOWLER_OUTCOMES]]
            for (gender, batting_period, bowling_period, batter, bowler, phase), counts in sorted(window_matchups.items())
            if counts.total() >= 18
        ],
        "format_baselines": {
            gender: {phase: globals_[gender, phase] for phase in PHASES}
            for gender in sorted(people)
        },
    }
