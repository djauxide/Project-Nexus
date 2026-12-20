import httpx
import pytest
from fastapi.testclient import TestClient

from src import main as nmos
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
            "/x-nmos/query/v1.3/devices",
            "/x-nmos/query/v1.3/sources",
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


@pytest.mark.asyncio
async def test_poll_preserves_all_is04_resource_types_and_unknown_fields():
    payloads = {
        "nodes": [{"id": "node-1", "label": "Camera node", "custom_extension": {"vendor": "test"}}],
        "devices": [{"id": "device-1", "node_id": "node-1", "type": "urn:x-nmos:device:generic"}],
        "sources": [{"id": "source-1", "device_id": "device-1", "format": "urn:x-nmos:format:video"}],
        "flows": [{"id": "flow-1", "source_id": "source-1", "custom": "kept"}],
        "senders": [{"id": "sender-1", "flow_id": "flow-1"}],
        "receivers": [{"id": "receiver-1", "format": "urn:x-nmos:format:video"}],
    }

    def handler(request):
        resource_type = request.url.path.rsplit("/", 1)[-1]
        return httpx.Response(200, json=payloads[resource_type])

    for cache in nmos.resource_cache.values():
        cache.clear()
    for seen in nmos.resource_seen.values():
        seen.clear()
    nmos.redis_client = None

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        await nmos._poll_registry(client, "http://registry.test")

    for resource_type, items in payloads.items():
        assert nmos.resource_cache[resource_type] == {
            item["id"]: item for item in items
        }
    assert nmos.resource_cache["nodes"]["node-1"]["custom_extension"] == {"vendor": "test"}
    assert nmos.resource_cache["flows"]["flow-1"]["custom"] == "kept"


def test_query_pagination_is_bounded_and_preserves_resource_fields():
    nmos.resource_cache["sources"].clear()
    nmos.resource_cache["sources"].update({
        f"source-{index}": {"id": f"source-{index}", "vendor_field": index}
        for index in range(4)
    })

    with TestClient(app) as client:
        response = client.get("/x-nmos/query/v1.3/sources?offset=1&limit=2")
        too_many = client.get("/x-nmos/query/v1.3/sources?limit=1001")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == ["source-1", "source-2"]
    assert response.json()[0]["vendor_field"] == 1
    assert too_many.status_code == 422


def test_local_is04_registration_route_is_not_exposed():
    with TestClient(app) as client:
        response = client.post(
            "/x-nmos/node/v1.3/resource?resource_type=node",
            json={"id": "local-node", "label": "Local node"},
        )

    assert response.status_code in (404, 405)


def test_topology_correlates_signal_path_and_surfaces_orphans():
    for cache in nmos.resource_cache.values():
        cache.clear()
    nmos.resource_cache["nodes"]["node-1"] = {"id": "node-1"}
    nmos.resource_cache["devices"]["device-1"] = {"id": "device-1", "node_id": "node-1"}
    nmos.resource_cache["sources"]["source-1"] = {"id": "source-1", "device_id": "device-1"}
    nmos.resource_cache["flows"]["flow-1"] = {"id": "flow-1", "source_id": "source-1"}
    nmos.resource_cache["senders"]["sender-1"] = {"id": "sender-1", "flow_id": "flow-1"}
    nmos.resource_cache["receivers"]["receiver-1"] = {
        "id": "receiver-1",
        "subscription": {"sender_id": "sender-missing"},
    }

    with TestClient(app) as client:
        response = client.get("/nexus/v1/topology")

    assert response.status_code == 200
    topology = response.json()
    assert len(topology["edges"]) == 4
    assert topology["edges"][0]["relation"] == "contains_device"
    assert topology["edges"][-1]["relation"] == "transmits_flow"
    assert topology["unresolved_references"][0]["to"]["id"] == "sender-missing"
