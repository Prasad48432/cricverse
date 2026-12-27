import os
from io import BytesIO

import psycopg
import pytest

from cricverse.data.catalog import build_catalog, load_catalog, write_catalog
from cricverse.data.normalize import outcome_code
from cricverse.data.publish import publish
from cricverse.data.source import acquire


def test_catalog_is_reproducible(make_archive, tmp_path):
    source = make_archive()
    first, second = tmp_path / "first.json", tmp_path / "second.json"
    write_catalog(first, build_catalog(source, "ipl"))
    write_catalog(second, build_catalog(source, "ipl"))
    assert first.read_bytes() == second.read_bytes()
    catalog = load_catalog(first)
    assert catalog["source"]["license"] == "ODC-BY-1.0"
    assert len(catalog["profiles"]) == 22
    profiles = {row["player_id"]: row for row in catalog["profiles"]}
    assert profiles["a0"]["stats"]["bat"]["balls"] == 360
    assert profiles["a0"]["stats"]["bat"]["runs"] == 600
    assert profiles["a0"]["matches"] == 3
    assert profiles["a10"]["stats"]["bat"]["balls"] == 0
    assert profiles["a10"]["rating"] is None
    assert {row["player_id"] for row in catalog["primes"]} == {"a0", "b0"}
    prior = catalog["baselines"][0]["phases"]
    for phase in prior:
        weights = profiles["a10"]["probabilities"]["bat"][phase]
        assert weights == pytest.approx(profiles["b10"]["probabilities"]["bat"][phase])
        assert sum(weights) == pytest.approx(1)
    assert profiles["a10"]["confidence"]["bat"] == 0
    assert all(sum(distribution) == pytest.approx(1) for distribution in prior.values())
    first.write_bytes(first.read_bytes().replace(b"Archive A", b"Archive Q"))
    with pytest.raises(ValueError, match="version hash"):
        load_catalog(first)


@pytest.mark.parametrize("format_name", ["test", "odi", "t20i"])
def test_formats_keep_distinct_catalogs_and_country_era_pools(make_archive, format_name):
    result = build_catalog(make_archive(format_name), format_name)
    assert result["format"] == format_name
    assert {pool["period"] for pool in result["pools"]} == {"2025-2029"}
    assert {pool["team"] for pool in result["pools"]} == {"Archive A", "Archive B"}


def test_wrong_hash_and_wrong_competition(make_archive):
    archive = make_archive()
    with pytest.raises(ValueError, match="SHA-256 mismatch"):
        build_catalog(archive, "ipl", "0" * 64)
    with pytest.raises(ValueError, match="does not belong"):
        build_catalog(archive, "t20i")


def test_cache_survives_a_non_zip_refresh(make_archive, tmp_path, monkeypatch):
    stored = tmp_path / "ipl_json.zip"
    original = make_archive().read_bytes()
    stored.write_bytes(original)
    calls = []

    def blocked(request, *, timeout):
        calls.append(request.full_url)
        return BytesIO(b"<html>Browser challenge</html>")

    monkeypatch.setattr("cricverse.data.source.urlopen", blocked)
    assert acquire("ipl", tmp_path) == stored
    assert not calls
    with pytest.raises(ValueError, match="non-ZIP response"):
        acquire("ipl", tmp_path, refresh=True)
    assert stored.read_bytes() == original


def test_compound_and_extra_encoding():
    ball = {"batter": "P", "runs": {"batter": 4, "total": 5}, "extras": {"noballs": 1}}
    assert outcome_code(ball) == "no_ball_4"
    assert outcome_code({**ball, "extras": {"noballs": 1, "byes": 2}}) is None
    assert outcome_code({
        "batter": "P", "runs": {"batter": 0, "total": 0},
        "wickets": [{"kind": "run out", "player_out": "other"}],
    }) is None


@pytest.mark.postgres
def test_catalog_publication_is_idempotent_and_private(catalog):
    url = os.getenv("CRICVERSE_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set CRICVERSE_TEST_DATABASE_URL to test the migrated database")
    publish(catalog, url)
    assert not publish(catalog, url)
    with psycopg.connect(url) as conn:
        assert conn.execute(
            "select artifact from cricket.catalogs where version = %s", (catalog["version"],)
        ).fetchone()[0] == catalog
        assert conn.execute(
            "select count(*) from cricket.profiles where catalog_version = %s", (catalog["version"],)
        ).fetchone()[0] == len(catalog["profiles"]) + len(catalog["primes"])
        assert conn.execute(
            "select count(*) from cricket.pools where catalog_version = %s", (catalog["version"],)
        ).fetchone()[0] == len(catalog["pools"])
        assert conn.execute(
            "select bool_and(relrowsecurity) from pg_class where oid in "
            "('cricket.catalogs'::regclass, 'cricket.profiles'::regclass, 'cricket.pools'::regclass)"
        ).fetchone() == (True,)
        assert conn.execute(
            "select not exists (select 1 from information_schema.table_privileges "
            "where table_schema = 'cricket' and grantee = 'PUBLIC')"
        ).fetchone() == (True,)
