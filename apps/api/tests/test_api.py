from fastapi.testclient import TestClient

from cricverse.data.catalog import write_catalog
from cricverse.main import create_app

FIXTURE = {"period": "2025", "first": "Archive A", "second": "Archive B"}


def test_practice_runs_on_server_and_rejects_outcomes_from_client(catalog, tmp_path):
    path = tmp_path / "catalog.json"
    write_catalog(path, catalog)
    with TestClient(create_app(path)) as client:
        assert client.get("/health").json() == {"status": "ok", "ipl_rules_version": "ipl-1"}
        published = client.get("/v1/ipl/catalog").json()
        assert published["seasons"] == [{"period": "2025", "teams": ["Archive A", "Archive B"]}]
        assert published["version"] == catalog["version"]
        response = client.post("/v1/ipl/practice", json=FIXTURE)
        assert response.status_code == 200
        result = response.json()
        assert result["catalog_version"] == catalog["version"]
        assert len(result["players"]) == 22
        assert result["match"]["innings"][0]["batting_team"] == "Archive A"
        assert result["match"]["innings"][0]["deliveries"]
        assert client.post("/v1/ipl/practice", json={**FIXTURE, "winner": "Archive A"}).status_code == 422
        assert client.post("/v1/ipl/practice", json={**FIXTURE, "seed": 1}).status_code == 422
        assert client.post("/v1/ipl/practice", json={**FIXTURE, "second": "Archive A"}).status_code == 422


def test_empty_catalog_has_clear_unavailable_state():
    with TestClient(create_app()) as client:
        assert client.get("/v1/ipl/catalog").json()["seasons"] == []
        assert client.post("/v1/ipl/practice", json=FIXTURE).status_code == 503
