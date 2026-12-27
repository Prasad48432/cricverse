import os
from collections import Counter
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from cricverse.data.catalog import load_catalog
from cricverse.draft import POWERS, Draft, can_assign
from cricverse.draft_catalog import DEFAULT_REQUIREMENTS, DraftCatalog, Pool
from cricverse.draft_match import batting_value, make_lineup, recommended, start_match
from cricverse.draft_round import RoundDraft
from cricverse.draft_teams import COUNTRIES_BY_FORMAT, country_key
from cricverse.local_store import LocalDraftStore, draft_snapshot, restore_draft
from cricverse.main import create_app
from cricverse.roster import DEFAULT_LIMITS
from cricverse.simulation.formats import simulate_format
from cricverse.simulation.outcomes import OUTCOME_INDEX


@pytest.fixture(scope="module")
def directory():
    root = os.getenv("CRICVERSE_TEST_DRAFT_DATA")
    if not root:
        pytest.skip("Set CRICVERSE_TEST_DRAFT_DATA to all four historical catalog files")
    return Path(root)


@pytest.fixture(scope="module")
def catalogs(directory):
    return {name: DraftCatalog(load_catalog(directory / f"{name}.json"))
            for name in ("ipl", "test", "odi", "t20i")}


def test_matching_reserves_rare_identities():
    assert not can_assign([{"only"}, {"only"}])
    assert can_assign([{"keeper", "opener"}, {"keeper"}])


@pytest.mark.parametrize("format_name", ["test", "odi", "t20i", "ipl"])
def test_active_pools_follow_observed_country_periods_and_powers(catalogs, format_name):
    catalog = catalogs[format_name]
    allowed = COUNTRIES_BY_FORMAT.get(format_name)
    if allowed is None:
        assert catalog.pools == tuple(catalog.by_key.values())
    else:
        assert catalog.pools == tuple(pool for pool in catalog.by_key.values() if country_key(pool.team) in allowed)
        assert catalog.identities["any"] == {card.id for pool in catalog.pools for card in pool.cards}
        assert all(len(pool.cards) >= 5 for pool in catalog.pools)
        teams = {country_key(pool.team) for pool in catalog.pools}
        assert "india" in teams and "icc world xi" not in teams
        if format_name == "test":
            assert {"scotland", "netherlands", "united states"}.isdisjoint(teams)
        else:
            assert "united states" in teams
            assert {"costa rica", "finland"}.isdisjoint(teams)
    keys = {pool.key for pool in catalog.pools}
    draft = RoundDraft(catalog, "cpu", "roles", seed=84)
    for action in ("spin", "reroll"):
        draft.command(0, action, [], None, None, None)
        view = draft.public(seat=0)
        assert (view["pool"]["team"], view["pool"]["period"]) in keys
        assert all((pool["team"], pool["period"]) in keys for pool in view["orbit"])
    with draft.for_seat(0):
        pairs = draft.pick_options(draft.offer, 2)
    if pairs:
        draft.command(0, "double", [], None, None, None)
        first, partners = next(iter(pairs.items()))
        draft.command(0, "pick", [first, partners[0]], None, None, None)
    draft.command(1, "cpu", [], None, None, None)
    assert draft.round_seats[1].pool.key in keys
    draft.deadline = 0
    draft.timeout()
    assert all((card.team, card.period) in keys for squad in draft.squads for card in squad)


def test_restore_preserves_drafted_cards_but_replaces_excluded_offer(catalogs):
    catalog = catalogs["t20i"]
    excluded = next(pool for pool in catalog.by_key.values() if pool.team in {"Costa Rica", "Finland"})
    active = next(pool for pool in catalog.pools if pool.team == "India")
    draft = RoundDraft(catalog, "local", "classic", seed=42, account_seats=(0, 1))
    already_drafted, *offer = excluded.cards
    draft.squads[0] = [already_drafted]
    draft.round_seats[0].pool = excluded
    draft.round_seats[1].pool = excluded
    draft.round_seats[1].offer = tuple(offer)
    draft.round_seats[1].double = True
    draft.round_seats[1].pick_intent = offer[0].id
    draft.round_seats[1].orbit = [excluded.public(), active.public()]
    restored = restore_draft(draft_snapshot(draft), {catalog.version: catalog})
    assert restored.squads[0] == [already_drafted]
    assert restored.public(seat=1)["offer"] == []
    assert restored.round_seats[1].pool is None and restored.round_seats[1].pick_intent is None
    assert "double" in restored.powers[1]
    restored.deadline = 0
    restored.timeout()
    assert restored.round_number == 2
    assert (restored.squads[1][0].team, restored.squads[1][0].period) in catalog.country_by_pool


@pytest.mark.parametrize("format_name", ["test", "odi", "t20i", "ipl"])
@pytest.mark.parametrize("mode", ["classic", "roles"])
def test_full_historical_drafts_and_custom_games(catalogs, format_name, mode):
    opponent = "local" if mode == "classic" else "cpu"
    draft = Draft(catalogs[format_name], opponent, mode, seed=64, group_size=2 if mode == "roles" else 1)
    assert draft.powers == [set(POWERS), set(POWERS)]
    for _ in range(100):
        if draft.complete:
            break
        if opponent == "cpu" and draft.turn == 1:
            draft.cpu_step()
        elif draft.pool is None:
            draft.spin()
        else:
            draft.pick(draft.best_picks())
    assert draft.complete
    assert len({card.id for squad in draft.squads for card in squad}) == 22
    if mode == "roles":
        for squad in draft.squads:
            assert Counter(card.stage for card in squad) == DEFAULT_REQUIREMENTS
    else:
        for squad in draft.squads:
            assert all(card.stage is None for card in squad)
            counts = Counter(card.primary_role for card in squad)
            assert all(low <= counts[role] <= high for role, (low, high) in DEFAULT_LIMITS.items())
            assert sum(card.can_bowl and card.primary_role != "keeper" for card in squad) >= 5
    selected = tuple(recommended(squad) for squad in draft.squads)
    with pytest.raises(ValueError, match="Batting order"):
        start_match(draft, (selected[1], selected[1]))
    assert draft.result is None
    result = start_match(draft, selected)
    assert set(result["players"]) == {card.id for squad in draft.squads for card in squad}
    assert [team["name"] for team in result["teams"]] == list(draft.names)
    assert start_match(draft, selected) is result
    assert {inning.batting_team for inning in result["match"].innings} <= set(draft.names)
    for innings, card in zip(result["match"].innings, result["scorecards"]):
        assert sum(row["runs"] for row in card["batting"]) + sum(card["extras"].values()) == innings.runs
        assert sum(row["out"] for row in card["batting"]) == innings.wickets


def test_classic_keeps_whole_pool_and_explains_infeasible_choices(catalogs):
    catalog = catalogs["ipl"]
    draft = Draft(catalog, "local", "classic", seed=4)
    pool = next(pool for pool in catalog.pools if len({card.primary_role for card in pool.cards}) == 4)
    assert draft.offer_for(pool, 1) == pool.cards
    assert {card.primary_role for card in pool.cards if card.id in draft.pick_options(pool.cards, 1)} == set(DEFAULT_LIMITS)
    staged = Draft(catalog, "local", "roles", seed=4)
    staged.spin()
    assert staged.stage == "opener" and all("opener" in card.roles for card in staged.offer)
    assert draft.stage is None

    used = {pool.cards[0].id}
    def candidates(role, count, capable=None):
        chosen = []
        for card in catalog.cards.values():
            if card.primary_role == role and card.id not in used and (capable is None or card.can_bowl == capable):
                chosen.append(card)
                used.add(card.id)
                if len(chosen) == count:
                    return chosen
        raise AssertionError(f"Missing test candidates for {role}")

    batters = candidates("batter", 6)
    keepers = candidates("keeper", 3)
    all_rounders = candidates("all_rounder", 3, True)
    bowlers = candidates("bowler", 3, True)
    nominal = candidates("bowler", 1, False)[0]
    draft.squads[0] = [*batters[:4], *all_rounders]
    assert draft.feasible(draft.squads)
    assert draft.unavailable(batters[4]) == "Insufficient remaining roster slots for required roles."
    assert draft.unavailable(batters[0]) == "Already drafted."
    assert draft.feasible(draft.with_picks((keepers[0], bowlers[1])))
    assert not draft.feasible(draft.with_picks((keepers[0], batters[4])))
    assert not draft.feasible(draft.with_picks((batters[0],), replacement=1))
    draft.squads[0] = [*batters[:4], *all_rounders[:2], keepers[0], bowlers[0]]
    draft.pool, draft.offer = pool, tuple(batters[4:])
    assert len(draft.pick_options(draft.offer, 1)) == 2
    with pytest.raises(ValueError, match="two valid picks"):
        draft.power("double", None, None)
    assert "double" in draft.powers[0]
    draft.squads[0] = [*batters[:5], *all_rounders[:2], keepers[0]]
    draft.offer = (nominal,)
    assert not draft.feasible(draft.with_picks((nominal,)))
    assert draft.unavailable(nominal) == "Required bowling options remaining."
    with pytest.raises(ValueError, match="Required bowling options"):
        draft.pick([nominal.id])
    draft.squads[0] = [*batters[:5], *keepers[:2]]
    assert draft.unavailable(batters[-1]) == "Batter limit reached."
    assert draft.unavailable(keepers[-1]) == "Wicketkeeper limit reached."


def test_sparse_specialist_bowlers_use_tail_priors_and_bat_down_the_order(catalogs):
    catalog = catalogs["ipl"]
    sandeep = catalog.cards["Rajasthan Royals", "2024", "ce820073"]
    assert sandeep.primary_role == "bowler" and sandeep.can_bowl
    assert sandeep.profile["stats"]["bat"]["balls"] == 0
    assert "middle" not in sandeep.roles and sandeep.profile["batting_position"] >= 9
    for name in ("JJ Bumrah", "YS Chahal"):
        samples = [card for card in catalog.cards.values() if card.profile["name"] == name and card.can_bowl]
        assert samples and all(card.primary_role == "bowler" for card in samples)
    mid = sandeep.profile["probabilities"]
    wicket = OUTCOME_INDEX["wicket"]
    assert mid["bat"]["middle"][wicket] > catalog.baseline["middle"][wicket]
    assert mid["bat"] != mid["bowl"]
    assert batting_value(replace(sandeep, profile={**sandeep.profile, "rating": 100})) == batting_value(sandeep)

    draft = Draft(catalog, "local", "classic", seed=27)
    draft.squads[0] = [sandeep]
    while not draft.complete:
        draft.spin()
        draft.pick(draft.best_picks())
    selections = [recommended(squad) for squad in draft.squads]
    assert selections[0].batting_order.index(sandeep.id) >= 8
    lineups = tuple(make_lineup(name, squad, selection, "ipl")
                    for name, squad, selection in zip(draft.names, draft.squads, selections))
    for selection, lineup, squad in zip(selections, lineups, draft.squads):
        lineup.validate()
        assert set(lineup.over_plan) <= {card.id for card in squad if card.can_bowl}
        assert selection.keeper not in lineup.over_plan
    runs_by_player = []
    for seed in range(150):
        match = simulate_format("ipl", lineups, catalog.baseline, seed, observed_roles=True)
        faced = [ball.bat_runs for ball in match.innings[0].deliveries if ball.striker == sandeep.id]
        if faced:
            runs_by_player.append(sum(faced))
    assert len(runs_by_player) >= 5
    assert sum(runs_by_player) / len(runs_by_player) < 12
    assert sum(runs >= 50 for runs in runs_by_player) <= 1


def test_powers_change_legal_historical_selections_and_persist(catalogs, tmp_path):
    draft = Draft(catalogs["ipl"], "local", "classic", seed=7)
    draft.spin()
    first_pool = draft.pool.key
    draft.power("reroll", None, None)
    assert draft.pool.key != first_pool
    with pytest.raises(ValueError, match="already been used"):
        draft.power("reroll", None, None)
    with pytest.raises(ValueError, match="unavailable"):
        draft.power("time", None, None)
    draft.power("double", None, None)
    resumed_draw = restore_draft(draft_snapshot(draft), catalogs)
    assert resumed_draw.pool_rerolled and resumed_draw.double
    duplicate = draft.offer[0].id
    with pytest.raises(ValueError, match="distinct"):
        draft.pick([duplicate, duplicate])
    offer = draft.public()["offer"]
    first = next(card for card in offer if card["prime_preview"])
    assert first["prime_preview"]["stats"] == draft.catalog.primes[first["id"]]["stats"]
    with pytest.raises(ValueError, match="current picks"):
        draft.pick([first["id"], first["partners"][0]], "outside-offer")
    assert "prime" in draft.powers[0]
    draft.pick([first["id"], first["partners"][0]], first["id"])
    assert len(draft.squads[0]) == 2 and draft.turn == 1
    prime = draft.squads[0][0]
    assert prime.active == draft.catalog.primes[prime.id]
    assert set(prime.public()["powers_used"]) == {"reroll", "double", "prime"}
    assert set(draft.squads[0][1].public()["powers_used"]) == {"reroll", "double"}
    assert draft.squads[0][1].prime is None

    draft.spin()
    draft.pick(draft.best_picks())
    with pytest.raises(ValueError, match="Spin"):
        draft.power("swap", 1, None)
    outgoing = draft.squads[0][1]
    draft.spin()
    pool, clock = draft.pool.key, draft.deadline
    assert pool != (outgoing.team, outgoing.period)
    candidate = draft.options_for_swap(1)[0]
    assert (candidate.team, candidate.period) == pool
    draft.power("swap", 1, candidate.id)
    assert draft.squads[0][1].id == candidate.id
    assert draft.squads[0][1].public()["powers_used"] == ("swap",)
    assert draft.turn == 0 and draft.pool.key == pool and draft.deadline == clock
    assert candidate.id not in draft.best_picks()
    assert not draft.powers[0]

    store = LocalDraftStore(tmp_path / "drafts.sqlite")
    store.save(draft)
    restored = store.load(draft.id, catalogs)
    assert restored.public() == draft.public()
    assert restored.rng.getstate() == draft.rng.getstate()
    assert restored.squads[0][0].active == prime.active
    legacy = draft_snapshot(draft)
    del legacy["pool_rerolled"]
    legacy["squads"] = [[key[:5] for key in squad] for squad in legacy["squads"]]
    older = restore_draft(legacy, catalogs)
    assert older.squads[0][0].public()["powers_used"] == ("prime",)
    assert not older.squads[0][1].public()["powers_used"]


def test_api_round_authority_persistence_and_canonical_reveal(directory, tmp_path):
    store = tmp_path / "drafts.sqlite"
    with TestClient(create_app(directory / "ipl.json", directory, store)) as client:
        response = client.post("/v1/drafts", json={"format": "ipl", "mode": "classic", "opponent": "cpu"})
        assert response.status_code == 200
        draft = response.json()
        endpoint = "/v1/drafts/" + draft["id"]
        spin = client.post(endpoint + "/actions", json={"revision": 0, "action": "spin"}).json()
        assert spin["round"] == 1 and spin["deadline"] == draft["deadline"]
        assert spin["pool"] == spin["orbit"][-1]
        assert spin["server_time"] < spin["participants"][0]["reveal_at"] < spin["deadline"]
        assert spin["offer"]
        assert client.post(endpoint + "/actions", json={"revision": 0, "action": "spin"}).status_code == 409
        pick = client.post(endpoint + "/actions", json={"revision": 1, "action": "pick", "ids": [spin["offer"][0]["id"]]})
        assert pick.status_code == 200
        snapshot = pick.json()
        assert snapshot["squads"][0][0]["period"] == spin["pool"]["period"]
        assert snapshot["participants"][0]["fulfilled"] and not snapshot["participants"][1]["fulfilled"]
        assert client.post(endpoint + "/actions", json={"revision": 2, "action": "spin"}).status_code == 422
    with TestClient(create_app(directory / "ipl.json", directory, store)) as restarted:
        restored = restarted.get(endpoint).json()
        assert {k: v for k, v in restored.items() if k != "server_time"} == {
            k: v for k, v in snapshot.items() if k != "server_time"}


@pytest.mark.parametrize("uses", [(1, 0), (0, 1), (2, 2), (1, 2), (10, 10)])
def test_synchronized_rounds_double_pick_and_roster_feasibility(catalogs, uses):
    draft = RoundDraft(catalogs["ipl"], "local", "classic", seed=73)
    seen = []
    while not draft.complete:
        round_number = draft.round_number
        seen.append(round_number)
        deadline = draft.deadline
        taking = [seat for seat in (0, 1) if not draft.fulfilled(seat)]
        for seat in taking:
            draft.command(seat, "spin", [], None, None, None)
            assert draft.deadline == deadline
            if round_number == 11 and "double" in draft.powers[seat]:
                with pytest.raises(ValueError, match="two roster slots"):
                    draft.command(seat, "double", [], None, None, None)
        for seat in taking:
            if uses[seat] == round_number:
                draft.command(seat, "double", [], None, None, None)
                assert "double" in draft.powers[seat]
                if seat == 0:
                    with pytest.raises(ValueError, match="distinct"):
                        draft.command(seat, "pick", ["invalid", "invalid"], None, None, None)
                    assert "double" in draft.powers[seat]
            with draft.for_seat(seat):
                ids = draft.best_picks()
            draft.command(seat, "pick", ids, None, None, None)
            if uses[seat] == round_number:
                assert "double" not in draft.powers[seat]
                assert len(draft.squads[seat]) == round_number + 1
                assert all("double" in card.powers_used for card in draft.squads[seat][-2:])
                if draft.fulfilled(seat) and not draft.complete:
                    with pytest.raises(ValueError, match="fulfilled"):
                        draft.command(seat, "spin", [], None, None, None)
    assert draft.round_number == 11 and draft.complete and draft.feasible(draft.squads)
    if uses[0] == uses[1]:
        assert uses[0] + 1 not in seen
    assert len({card.id for squad in draft.squads for card in squad}) == 22


def test_partial_double_pick_survives_reconnect_and_times_out_without_spending(catalogs):
    draft = RoundDraft(catalogs["ipl"], "local", "classic", seed=73)
    draft.command(0, "spin", [], None, None, None)
    draft.command(0, "double", [], None, None, None)
    first = next(card["id"] for card in draft.public()["offer"] if card["partners"])
    draft.command(0, "intent", [], None, first, None)
    resumed = restore_draft(draft_snapshot(draft), catalogs)
    assert resumed.public()["pick_intent"] == first
    assert resumed.public(seat=1)["pick_intent"] is None
    assert resumed.public(seat=1)["participants"][0]["pool"] == draft.public()["pool"]
    assert not resumed.public(seat=1)["offer"]
    resumed.deadline = 0
    resumed.timeout()
    assert resumed.round_number == 2
    assert [len(squad) for squad in resumed.squads] == [1, 1]
    assert resumed.squads[0][0].id == first
    assert "double" in resumed.powers[0]
    with pytest.raises(ValueError, match="has not expired"):
        resumed.timeout()


def test_expired_round_recovers_from_a_pool_with_no_eligible_players(catalogs):
    draft = RoundDraft(catalogs["ipl"], "local", "classic", seed=73)
    while draft.round_number < 11:
        for seat in (0, 1):
            draft.command(seat, "spin", [], None, None, None)
            with draft.for_seat(seat):
                ids = draft.best_picks()
            draft.command(seat, "pick", ids, None, None, None)
    with draft.for_seat(0):
        impossible = Pool("Empty historical pool", "1900", ())
        draft.pool, draft.offer = impossible, impossible.cards
    draft.deadline = 0
    draft.timeout()
    assert draft.complete and draft.feasible(draft.squads)
    assert (draft.squads[0][-1].team, draft.squads[0][-1].period) != impossible.key
    assert draft.powers == [set(POWERS), set(POWERS)]
