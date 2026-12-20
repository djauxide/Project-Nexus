"""
NEXUS NMOS IS-04/IS-05 Registry Service
Active polling of external registries + local registration.
"""
import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Set

import httpx
import redis.asyncio as aioredis
from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .is07 import router as is07_router
from .is08 import router as is08_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

# ── Models ────────────────────────────────────────────────────────────────────


# ── State ─────────────────────────────────────────────────────────────────────

IS04_RESOURCE_TYPES = ("nodes", "devices", "sources", "flows", "senders", "receivers")
resource_cache: Dict[str, Dict[str, dict]] = {kind: {} for kind in IS04_RESOURCE_TYPES}
nodes_cache = resource_cache["nodes"]
flows_cache = resource_cache["flows"]
senders_cache = resource_cache["senders"]
receivers_cache = resource_cache["receivers"]
ws_clients: Set[WebSocket] = set()
resource_seen: Dict[str, Dict[str, datetime]] = {kind: {} for kind in IS04_RESOURCE_TYPES}
redis_client: Optional[aioredis.Redis] = None

EXTERNAL_REGISTRIES: List[str] = [
    r.strip() for r in os.getenv("NMOS_REGISTRIES", "").split(",") if r.strip()
]
POLL_INTERVAL = int(os.getenv("NMOS_POLL_INTERVAL", "10"))

# ── Lifespan ──────────────────────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(app: FastAPI):
    global redis_client
    redis_url = os.getenv("REDIS_URL", "redis://localhost:6379")
    try:
        redis_client = await aioredis.from_url(redis_url, decode_responses=True)
        await _load_cache()
        logger.info("Redis connected")
    except Exception as e:
        logger.warning(f"Redis unavailable: {e}")
        redis_client = None

    cleanup_task = asyncio.create_task(_cleanup_loop())
    poll_task = asyncio.create_task(_active_poll_loop()) if EXTERNAL_REGISTRIES else None

    yield

    cleanup_task.cancel()
    if poll_task:
        poll_task.cancel()
    if redis_client:
        await redis_client.aclose()


async def _load_cache():
    if not redis_client:
        return
    keys = await redis_client.keys("is04:nodes:*")
    for key in keys:
        data = await redis_client.get(key)
        if data:
            try:
                resource = json.loads(data)
                if isinstance(resource, dict) and resource.get("id"):
                    nodes_cache[resource["id"]] = resource
                    resource_seen["nodes"][resource["id"]] = datetime.utcnow()
            except Exception:
                pass
    logger.info(f"Loaded {len(nodes_cache)} nodes from Redis")


async def _cleanup_loop():
    while True:
        await asyncio.sleep(30)
        now = datetime.utcnow()
        for resource_type, cache in resource_cache.items():
            expired = [
                rid for rid in cache
                if rid in resource_seen[resource_type]
                and now - resource_seen[resource_type][rid] > timedelta(seconds=60)
            ]
            for rid in expired:
                del cache[rid]
                resource_seen[resource_type].pop(rid, None)
                if resource_type == "nodes" and redis_client:
                    await redis_client.delete(f"is04:nodes:{rid}")
                logger.info("Expired IS-04 resource: %s/%s", resource_type, rid)


async def _active_poll_loop():
    """Poll external IS-04 registries and merge into local cache."""
    logger.info(f"Active NMOS polling: {EXTERNAL_REGISTRIES}, interval={POLL_INTERVAL}s")
    async with httpx.AsyncClient(timeout=5.0) as client:
        while True:
            for registry_url in EXTERNAL_REGISTRIES:
                await _poll_registry(client, registry_url)
            await asyncio.sleep(POLL_INTERVAL)


async def _poll_registry(client: httpx.AsyncClient, base_url: str):
    """Read and preserve raw IS-04 Query API resources without schema coercion."""
    base = base_url.rstrip("/")
    changed = False
    for resource_type in IS04_RESOURCE_TYPES:
        url = f"{base}/x-nmos/query/v1.3/{resource_type}"
        try:
            response = await client.get(url)
            if response.status_code != 200:
                continue
            items = response.json()
            if not isinstance(items, list):
                logger.warning("Invalid IS-04 response type for %s from %s", resource_type, base)
                continue
            for item in items:
                if not isinstance(item, dict) or not isinstance(item.get("id"), str):
                    continue
                stored = dict(item)
                resource_cache[resource_type][item["id"]] = stored
                resource_seen[resource_type][item["id"]] = datetime.utcnow()
                if resource_type == "nodes" and redis_client:
                    await redis_client.set(f"is04:nodes:{item['id']}", json.dumps(stored), ex=120)
                changed = True
        except (httpx.HTTPError, ValueError, TypeError) as exc:
            logger.debug("IS-04 poll failed for %s at %s: %s", resource_type, base, exc)
    if changed:
        await _broadcast({
            "type": "registry_sync",
            "registry": base_url,
            "resources": {kind: len(cache) for kind, cache in resource_cache.items()},
            "timestamp": datetime.utcnow().isoformat(),
        })


# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(title="NEXUS NMOS Registry", version="1.4.0", lifespan=lifespan)
cors_origins = [origin.strip() for origin in os.getenv("NMOS_CORS_ORIGINS", "").split(",") if origin.strip()]
if cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_methods=["GET"],
        allow_headers=["Authorization", "Content-Type"],
    )

app.include_router(is07_router)
app.include_router(is08_router)

# ── IS-04 Node Registry ───────────────────────────────────────────────────────


@app.get("/x-nmos/node/v1.3/self")
async def get_self():
    return {
        "id": "nexus-registry-01",
        "label": "NEXUS NMOS Registry",
        "hostname": os.getenv("HOSTNAME", "nmos-registry"),
        "services": [
            {"href": "/x-nmos/query/v1.3/", "type": "urn:x-nmos:service:query"},
        ],
    }


def _page(items: List[dict], offset: int, limit: int) -> List[dict]:
    return items[offset:offset + limit]



@app.get("/x-nmos/query/v1.3/nodes")
async def query_nodes(offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    return _page(list(nodes_cache.values()), offset, limit)


@app.get("/x-nmos/query/v1.3/devices")
async def query_devices(offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    return _page(list(resource_cache["devices"].values()), offset, limit)


@app.get("/x-nmos/query/v1.3/sources")
async def query_sources(offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    return _page(list(resource_cache["sources"].values()), offset, limit)


@app.get("/x-nmos/query/v1.3/flows")
async def query_flows(offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    return _page(list(flows_cache.values()), offset, limit)


@app.get("/x-nmos/query/v1.3/senders")
async def query_senders(offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    return _page(list(senders_cache.values()), offset, limit)


@app.get("/x-nmos/query/v1.3/receivers")
async def query_receivers(offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    return _page(list(receivers_cache.values()), offset, limit)



def _build_topology() -> dict:
    """Correlate IS-04 identifiers without inventing missing relationships."""
    relationships = (
        ("devices", "node_id", "nodes", "contains_device"),
        ("sources", "device_id", "devices", "owns_source"),
        ("flows", "source_id", "sources", "carries_source"),
        ("senders", "flow_id", "flows", "transmits_flow"),
    )
    edges = []
    unresolved = []
    for source_type, field, target_type, relation in relationships:
        targets = resource_cache[target_type]
        for resource_id, resource in resource_cache[source_type].items():
            target_id = resource.get(field)
            if not isinstance(target_id, str) or not target_id:
                continue
            edge = {
                "relation": relation,
                "from": {"type": source_type, "id": resource_id},
                "to": {"type": target_type, "id": target_id},
            }
            (edges if target_id in targets else unresolved).append(edge)

    for receiver_id, receiver in receivers_cache.items():
        subscription = receiver.get("subscription")
        sender_id = subscription.get("sender_id") if isinstance(subscription, dict) else None
        if not isinstance(sender_id, str) or not sender_id:
            continue
        edge = {
            "relation": "connected_to",
            "from": {"type": "senders", "id": sender_id},
            "to": {"type": "receivers", "id": receiver_id},
        }
        (edges if sender_id in senders_cache else unresolved).append(edge)

    return {
        "counts": {kind: len(cache) for kind, cache in resource_cache.items()},
        "edges": edges,
        "unresolved_references": unresolved,
    }


@app.get("/nexus/v1/topology")
async def query_topology():
    return _build_topology()


# ── IS-05 Connection Management (disabled) ───────────────────────────────────
# Connection staging and activation are intentionally not exposed in this phase.
# NEXUS discovery remains read-only; no IS-05 write path is registered.

# ── WebSocket ─────────────────────────────────────────────────────────────────


@app.websocket("/ws/registry")
async def registry_ws(ws: WebSocket):
    await ws.accept()
    ws_clients.add(ws)
    try:
        await ws.send_json({
            "type": "initial_state",
            "nodes": len(nodes_cache),
            "flows": len(flows_cache),
            "senders": len(senders_cache),
            "receivers": len(receivers_cache),
            "timestamp": datetime.utcnow().isoformat(),
        })
        while True:
            msg = await ws.receive_text()
            data = json.loads(msg)
            if data.get("action") == "ping":
                await ws.send_json({"type": "pong"})
            elif data.get("action") == "get_nodes":
                await ws.send_json({"type": "nodes", "data": list(nodes_cache.values())})
            elif data.get("action") == "get_flows":
                await ws.send_json({"type": "flows", "data": list(flows_cache.values())})
    except WebSocketDisconnect:
        ws_clients.discard(ws)


async def _broadcast(message: dict):
    dead = set()
    for ws in ws_clients:
        try:
            await ws.send_json(message)
        except Exception:
            dead.add(ws)
    ws_clients.difference_update(dead)

# ── Health ────────────────────────────────────────────────────────────────────


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "resources": {kind: len(cache) for kind, cache in resource_cache.items()},
        "nodes": len(nodes_cache),
        "devices": len(resource_cache["devices"]),
        "sources": len(resource_cache["sources"]),
        "flows": len(flows_cache),
        "senders": len(senders_cache),
        "receivers": len(receivers_cache),
        "external_registries": len(EXTERNAL_REGISTRIES),
        "redis": redis_client is not None,
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8010)
