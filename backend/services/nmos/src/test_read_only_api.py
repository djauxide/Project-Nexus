from fastapi.testclient import TestClient

from src.main import app


def test_health_reports_registry_counts():
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "healthy"
    assert body["nodes"] >= 0
    assert body["flows"] >= 0
    assert body["senders"] >= 0
    assert body["receivers"] >= 0


def test_query_resources_are_read_only_get_routes():
    with TestClient(app) as client:
        paths = (
            "/x-nmos/query/v1.3/nodes",
            "/x-nmos/query/v1.3/flows",
            "/x-nmos/query/v1.3/senders",
            "/x-nmos/query/v1.3/receivers",
        )
        for path in paths:
            response = client.get(path)
            assert response.status_code == 200
            assert isinstance(response.json(), list)


def test_is05_connection_mutations_are_not_exposed():
    with TestClient(app) as client:
        stage = client.post(
            "/x-nmos/connection/v1.1/single/receivers/test-receiver",
            json={"sender_id": "test-sender", "master_enable": True},
        )
        activate = client.post(
            "/x-nmos/connection/v1.1/single/receivers/test-receiver/activate"
        )

    assert stage.status_code in (404, 405)
    assert activate.status_code in (404, 405)
