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


def test_is08_mapping_and_registration_mutations_are_not_exposed():
    with TestClient(app) as client:
        input_registration = client.post(
            "/x-nmos/channelmapping/v1.0/inputs",
            json={"id": "input-1", "label": "Input 1"},
        )
        output_registration = client.post(
            "/x-nmos/channelmapping/v1.0/outputs",
            json={"id": "output-1", "label": "Output 1"},
        )
        activate = client.post(
            "/x-nmos/channelmapping/v1.0/map/activations",
            json=[{"output_id": "output-1", "channel_index": 0}],
        )
        clear = client.delete(
            "/x-nmos/channelmapping/v1.0/map/activations/output-1/0"
        )

    assert input_registration.status_code in (404, 405)
    assert output_registration.status_code in (404, 405)
    assert activate.status_code in (404, 405)
    assert clear.status_code in (404, 405)
