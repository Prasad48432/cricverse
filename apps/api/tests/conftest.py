import json
from zipfile import ZipFile

import pytest

from cricverse.data.catalog import build_catalog


@pytest.fixture
def make_archive(tmp_path):
    def build(format_name: str = "ipl"):
        clubs = {"Archive A": [f"A{i}" for i in range(11)], "Archive B": [f"B{i}" for i in range(11)]}
        people = {name: name.lower() for roster in clubs.values() for name in roster}
        innings = []
        for batting, bowling in (("Archive A", "Archive B"), ("Archive B", "Archive A")):
            order = clubs[batting]
            bowlers = clubs[bowling]
            overs = []
            for over in range(20):
                balls = [
                    {
                        "batter": order[0], "non_striker": order[1], "bowler": bowlers[2 + over % 5],
                        "runs": {"batter": ball % 5, "extras": 0, "total": ball % 5},
                    }
                    for ball in range(6)
                ]
                overs.append({"over": over, "deliveries": balls})
            innings.append({"team": batting, "overs": overs})
        match = {
            "meta": {"data_version": "1.3.0", "created": "2025-03-23", "revision": 1},
            "info": {
                "gender": "male", "season": "2025", "dates": ["2025-03-23"], "players": clubs,
                "registry": {"people": people}, "event": {"name": "Indian Premier League"},
                "match_type": {"ipl": "T20", "t20i": "IT20", "odi": "ODI", "test": "Test"}[format_name],
                "team_type": "club" if format_name == "ipl" else "international",
            },
            "innings": innings + [dict(innings[0], super_over=True)],
        }
        if format_name == "test":
            match["innings"].append({"team": "Archive A", "forfeited": True})
        archive = tmp_path / (format_name + ".zip")
        with ZipFile(archive, "w") as zipped:
            for i in range(3):
                zipped.writestr(f"{100 + i}.json", json.dumps(match))
        return archive
    return build


@pytest.fixture
def catalog(make_archive):
    return build_catalog(make_archive(), "ipl")
