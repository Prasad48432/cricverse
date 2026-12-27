from collections import defaultdict
from secrets import randbits

from pydantic import BaseModel, ConfigDict, Field

from .simulation.ipl import Lineup, Match, Player, simulate


class FixtureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period: str = Field(min_length=1, max_length=24)
    first: str = Field(min_length=1, max_length=100)
    second: str = Field(min_length=1, max_length=100)


class PracticeCatalog:
    def __init__(self, data: dict):
        if data["format"] != "ipl":
            raise ValueError("Practice requires an IPL profile catalog")
        self.version = data["version"]
        self.source = data["source"]
        self.profiles = {
            (row["period"], row["player_id"]): row
            for row in data["profiles"] if row["gender"] == "male"
        }
        self.baselines = {
            row["period"]: {phase: tuple(weights) for phase, weights in row["phases"].items()}
            for row in data["baselines"] if row["gender"] == "male"
        }
        self.members = {}
        teams = defaultdict(list)
        for pool in data["pools"]:
            if pool["gender"] != "male" or pool["period"] not in self.baselines:
                continue
            period, team = pool["period"], pool["team"]
            ranked = sorted(
                pool["members"],
                key=lambda ident: (-pool["members"][ident], ident),
            )
            if len(ranked) >= 11 and len(self.bowlers(period, ranked)) >= 5:
                self.members[period, team] = ranked
                teams[period].append(team)
        self.seasons = [
            {"period": period, "teams": sorted(names)}
            for period, names in sorted(teams.items(), reverse=True) if len(names) >= 2
        ]

    def bowlers(self, period: str, ids: list[str]) -> list[str]:
        balls = lambda ident: self.profiles[period, ident]["stats"]["bowl"]["balls"]
        return sorted(
            (ident for ident in ids if balls(ident) >= 12),
            key=lambda ident: (-balls(ident), ident),
        )

    def lineup(self, period: str, team: str, excluded: set[str]) -> Lineup:
        if (period, team) not in self.members:
            raise ValueError("This franchise and season have no playable historical pool")
        members = [ident for ident in self.members[period, team] if ident not in excluded]
        bowlers = self.bowlers(period, members)[:5]
        if len(bowlers) < 5 or len(members) < 11:
            raise ValueError("These franchise pools cannot produce two distinct XIs")
        bowler_set = set(bowlers)
        remaining = [ident for ident in members if ident not in bowler_set]
        selected = [*bowlers, *remaining[:6]]
        profiles = sorted(
            (self.profiles[period, ident] for ident in selected),
            key=lambda row: (-row["stats"]["bat"]["balls"], row["player_id"]),
        )
        players = tuple(Player(
            row["player_id"], row["name"],
            {phase: tuple(weights) for phase, weights in row["probabilities"]["bat"].items()},
            {phase: tuple(weights) for phase, weights in row["probabilities"]["bowl"].items()},
        ) for row in profiles)
        return Lineup(team, players, tuple(bowlers * 4))

    def play(self, fixture: FixtureRequest) -> tuple[Match, dict[str, str]]:
        if fixture.first == fixture.second:
            raise ValueError("Choose two different franchises")
        first = self.lineup(fixture.period, fixture.first, set())
        second = self.lineup(fixture.period, fixture.second, {player.id for player in first.batting_order})
        names = {player.id: player.name for team in (first, second) for player in team.batting_order}
        return simulate(first, second, self.baselines[fixture.period], randbits(128)), names
