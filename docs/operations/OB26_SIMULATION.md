# OB26 simulation slice — operator and developer notes

## Purpose

This is the first NEXUS ONE operator-facing slice for the Zeus bridge. It demonstrates a clearly labelled simulated OB26 production inventory and logical dependency graph. It is not a physical facility integration.

## Configuration

Backend:
- Set `NEXUS_ZEUS_MODE=simulation` to enable generated OB26 inventory and topology.
- Leave it unset or set it to any other value to keep the bridge disabled.
- The disabled mode intentionally returns empty inventory and topology.
- Do not set simulation mode in a production facility environment.

Frontend:
- Set `REACT_APP_API_URL` to the base URL of the NEXUS API when frontend and API are hosted separately.
- If the frontend and API share an origin, leave it unset.
- The operator view calls the authenticated read-only endpoints below.

## API surface

All endpoints require a valid NEXUS JWT.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/zeus/health` | Bridge mode, connectivity and safety status |
| GET | `/api/v1/zeus/capabilities` | Available and blocked capability declarations |
| GET | `/api/v1/zeus/endpoints` | Read-only endpoint inventory |
| GET | `/api/v1/zeus/topology` | Logical production dependency graph |

## OB26 simulation contents

- 10 camera senders
- 2 replay senders
- Programme and clean-feed monitor receivers
- Logical switcher, audio and graphics processing nodes
- Source-to-switcher, graphics-to-switcher, audio-to-switcher and switcher-to-destination edges

The topology is illustrative. It is not a representation of actual multicast addresses, PTP domains, network paths, NMOS registry state or device health.

## Safety invariants

- No route, switcher, NMOS or MXL write operation is exposed by this slice.
- The API never labels simulated endpoints as live.
- Disabled mode returns no synthetic endpoint list.
- A capability is not considered supported merely because a UI control exists.
- The actual Zeus kernel remains the authority for its Kubernetes-managed desired and observed state.

## Current integration limitations

1. The NEXUS frontend AuthContext currently initializes with a placeholder `demo-token`. This is not a signed backend JWT and will be rejected by the authenticated bridge endpoints. A proper frontend sign-in/session bootstrap is required before the view can retrieve API data.
2. The API requires a real JWT from `POST /api/v1/auth/login`. Do not weaken bridge authentication to work around the placeholder token.
3. No live Zeus northbound server/provider has been implemented yet. The current Zeus repository exposes Kubernetes controller reconciliation, not the NEXUS bridge service.
4. No physical hardware control, NMOS connection changes or MXL writes are part of this milestone.

## Acceptance checks before demonstration

- Build the API and frontend in CI.
- Verify unauthenticated calls return HTTP 401.
- Verify authenticated calls in simulation mode return 14 endpoints and a timestamped topology.
- Verify disabled mode returns empty endpoints and topology.
- Verify route-write and hardware-control capabilities remain unavailable.
- Verify the UI visibly distinguishes simulation, disabled and unavailable states.
- Add failure injection only after the topology contract and audit event model are agreed.
