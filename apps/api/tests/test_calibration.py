import os
from pathlib import Path
from statistics import mean, pstdev

import pytest

from cricverse.data.catalog import load_catalog
from cricverse.data.source import read_matches, sha256
from cricverse.practice import PracticeCatalog
from cricverse.simulation.ipl import simulate


@pytest.mark.archive
def test_historical_ipl_calibration_smoke():
    archive = os.getenv("CRICVERSE_TEST_ARCHIVE")
    catalog = os.getenv("CRICVERSE_TEST_CATALOG")
    if not archive or not catalog:
        pytest.skip("Set CRICVERSE_TEST_ARCHIVE and CRICVERSE_TEST_CATALOG for calibration")
    data = load_catalog(Path(catalog))
    assert data["source"]["archive_sha256"] == sha256(Path(archive))
    practice = PracticeCatalog(data)
    latest = practice.seasons[0]["period"]
    actual_runs, actual_wickets, known_match = [], [], False
    for match_id, match in read_matches(Path(archive), "ipl"):
        if match_id == "335982":
            first = match["innings"][0]
            assert sum(ball["runs"]["total"] for over in first["overs"] for ball in over["deliveries"]) == 222
            known_match = True
        if str(match["info"]["season"]) != latest or match["info"]["outcome"].get("method") or not match["innings"]:
            continue
        opening = match["innings"][0]
        if len(opening["overs"]) < 20:
            continue
        balls = [ball for over in opening["overs"] for ball in over["deliveries"]]
        actual_runs.append(sum(ball["runs"]["total"] for ball in balls))
        actual_wickets.append(sum(len(ball.get("wickets", [])) for ball in balls))
    assert known_match
    assert len(actual_runs) >= 30
    team_names = practice.seasons[0]["teams"]
    simulated_runs, simulated_wickets = [], []
    for seed in range(200):
        first = practice.lineup(latest, team_names[seed % len(team_names)], set())
        second_name = team_names[(seed + 1 + seed // len(team_names) % (len(team_names) - 1)) % len(team_names)]
        second = practice.lineup(latest, second_name, {player.id for player in first.batting_order})
        opening = simulate(first, second, practice.baselines[latest], seed).innings[0]
        simulated_runs.append(opening.runs)
        simulated_wickets.append(opening.wickets)
    print(
        f"{latest}: {len(actual_runs)} observed innings mean {mean(actual_runs):.1f} runs, "
        f"{mean(actual_wickets):.1f} wickets, run SD {pstdev(actual_runs):.1f}; "
        f"200 simulations mean {mean(simulated_runs):.1f} runs, {mean(simulated_wickets):.1f} wickets, "
        f"run SD {pstdev(simulated_runs):.1f}"
    )
    assert mean(simulated_runs) == pytest.approx(mean(actual_runs), abs=24)
    assert mean(simulated_wickets) == pytest.approx(mean(actual_wickets), abs=1.6)
    assert 0.5 <= pstdev(simulated_runs) / pstdev(actual_runs) <= 1.65
