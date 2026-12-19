# Zeus Orchestration Integration

## Decision

Project-Nexus remains the product-level broadcast platform. Zeus remains a separately versioned orchestration kernel and repository. Nexus consumes Zeus through a versioned northbound API; the repositories, release pipelines, credentials, and runtime deployments are not merged.

## Responsibility boundary

| Capability | Owner |
|---|---|
| Operator experience, production workspaces, user/session management, platform API gateway | Project-Nexus |
| Production workflow intent and cross-service coordination | Project-Nexus orchestration adapter |
| Declarative media runbooks, Kubernetes reconciliation, MXL fabric lifecycle, NAP scheduling | Zeus |
| NMOS IS-04/IS-05 registration and connection lifecycle | Zeus, exposed through a controlled adapter |
| Legacy SDI/Videohub/RossTalk and WAN contribution adapters | Zeus integration roadmap; hardware-specific drivers remain edge-side |
| Platform inventory, audit trail, user-facing alarms and dashboards | Project-Nexus, sourced from Zeus events |

## Target topology

```text
NEXUS operator console / touch panel
              |
       NEXUS API gateway
              |
  NEXUS Zeus integration adapter
  - identity-to-service credential exchange
  - request validation / policy mapping
  - idempotency and audit correlation
  - event normalization
              |
       Zeus northbound API
              |
       Zeus kernel (Go)
       - Runbook reconciler
       - ApplicationPackage reconciler
       - NMOS / fabric clients
              |
      MXL fabric + media NAPs
              |
       ST 2110 / MXL media plane
```

NATS may be used as the event transport between the Zeus adapter and Nexus, but it is not a substitute for the existing Kubernetes reconciliation and ownership model in Zeus. The uploaded Zeus Broadcast Orchestrator blueprint's NATS subjects and crosspoint concepts should be implemented behind the adapter and reconciler boundary, not by replacing the current CRD kernel.

## Integration rules

1. Nexus never writes directly to Zeus-managed Kubernetes resources.
2. Zeus owns desired-state reconciliation and finalizer/teardown semantics for Zeus CRDs.
3. All Nexus-originated commands carry a correlation ID, actor identity, requested operation, and idempotency key.
4. The adapter maps Nexus roles to narrowly scoped Zeus service permissions. Do not forward browser bearer tokens to Zeus.
5. A successful API acceptance is not proof of an on-air route. Surface the reconciled Zeus status and downstream NMOS/fabric health separately.
6. Events are at-least-once. Consumers must deduplicate by event ID and tolerate replay.
7. Hardware operations are disabled unless a discovered driver reports capability and health. Never simulate a successful physical take.
8. Keep PTP, IGMP, NMOS, MXL and endpoint diagnostics visible with timestamps and source provenance.

## Initial API surface

The integration adapter should expose these stable operations to Nexus:

- `GET /api/v1/zeus/health`
- `GET /api/v1/zeus/capabilities`
- `GET /api/v1/zeus/endpoints`
- `POST /api/v1/zeus/runbooks`
- `GET /api/v1/zeus/runbooks/{id}`
- `POST /api/v1/zeus/routes/salvo`
- `GET /api/v1/zeus/diagnostics/{endpointId}`
- WebSocket or NATS-backed event stream for topology, reconciliation, health and tally updates

The adapter must return an operation ID and correlation ID. Route/salvo responses must distinguish `accepted`, `reconciling`, `live`, `degraded`, `failed`, and `rolled_back`.

## Deployment boundary

- Deploy Nexus independently from Zeus.
- Deploy Zeus close to the media fabric, normally on the production Kubernetes cluster.
- Do not expose the Kubernetes API or NATS management port publicly.
- Use private service networking, mTLS between services, and short-lived service credentials.
- Keep production media control off serverless request runtimes; the Nexus web tier calls the private adapter.
- Local development may use Docker Compose and a simulated driver, clearly marked as simulation.

## Delivery gates

### Gate 1 — Contract and health
- Publish the versioned northbound contract.
- Add adapter health/capability checks.
- Verify Nexus can discover Zeus without mutating media state.

### Gate 2 — Read-only inventory
- List Zeus runbooks, applications, endpoints and reconciled status.
- Normalize PTP, IGMP, NMOS and MXL telemetry into Nexus events.
- Preserve source timestamps and health provenance.

### Gate 3 — Controlled routing
- Add role-mapped, idempotent salvo requests.
- Require destination/source validation and explicit bus protection checks.
- Test rollback and partial failure with fake drivers before enabling hardware.

### Gate 4 — Production adapters
- Add real NMOS, MXL and SDI/Videohub/WAN drivers one capability at a time.
- Run hardware-in-the-loop tests and timing/soak tests.
- Enable production controls only after the relevant gate is signed off.

## Non-goals for this integration

This integration does not merge repositories, replace Zeus's CRD reconciliation with an in-memory router, make Vercel the media control runtime, or claim sub-millisecond physical switching without hardware measurements.
