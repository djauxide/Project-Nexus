# NEXUS ONE — Competitive Positioning and Product Definition

## Executive decision

NEXUS should not be positioned as a replacement for established broadcast control and orchestration platforms. Nevion VideoIPath and Evertz MAGNUM-OS already offer broad broadcast control, orchestration, monitoring, topology/inventory and third-party integration capabilities.

The product hypothesis is that NEXUS can become an independent production-intelligence and orchestration layer across existing control domains. That proposition is not yet proven and must be validated through interoperability demonstrations.

## Market baseline

| Platform | Established strength | Implication for NEXUS |
|---|---|---|
| Nevion VideoIPath | Vendor-agnostic media orchestration, broadcast control, SDN, cloud orchestration, monitoring, NMOS and third-party drivers | Vendor neutrality and unified routing/control are not unique differentiators |
| Evertz MAGNUM-OS | Full-stack control, orchestration, monitoring, analytics, multiviewer management and third-party device control | A unified dashboard and alarm correlation are not unique differentiators |
| Grass Valley AMPP | Cloud/hybrid live production platform and workflow ecosystem | Cloud-native production alone is not a defensible position |
| Imagine Magellan | Broadcast routing/control and SDI/IP facility management | Routing and facility control are established product categories |

## Proposed product category

**Independent production-intelligence and orchestration layer.**

NEXUS coordinates production intent across multiple existing control systems. It should not assume ownership of a router, switch fabric, NMOS registry, switcher or audio console merely because it can display or call their APIs.

## Differentiation hypotheses to prove

1. **Production-level digital twin:** represent a complete production as a graph of sources, destinations, devices, networks, timing dependencies, services, operators and operational constraints.
2. **Cross-domain impact analysis:** calculate which productions and services are affected by a device, path, timing or network failure.
3. **Production portability:** compile a logical production template into site-specific runbooks using capability-aware adapters.
4. **Evidence-backed engineering copilot:** explain alarms and recommend remediation using topology, telemetry, event history and provenance. Recommendations must cite the actual signals used.
5. **Vendor-independent policy layer:** apply consistent approval, access, audit and change-control rules across multiple underlying systems.
6. **Safe autonomy:** progressively move from observe, to recommend, to approved execution, to bounded automation. No autonomous on-air action without explicit policy and verified device capability.

These are product hypotheses, not claims of implemented functionality or superiority over named competitors.

## Architecture boundary

- Project-Nexus owns operator experience, production intent, user-facing inventory, audit presentation, policy mapping and the cross-vendor production model.
- Zeus owns Kubernetes CRD reconciliation, ZeusRunbook and ZeusApplicationPackage lifecycle, MXL resource ownership, and its internal media orchestration semantics.
- Vendor and standards adapters own protocol translation and report the provenance and freshness of observations.
- Media devices remain authoritative for their actual connection, tally, timing and health state.

NEXUS must never report an operation as live merely because its API request was accepted.

## First vertical slice: OB26 read-only facility twin

### Demonstration scope

A simulated outside-broadcast production with:
- 10 camera senders
- 2 replay senders
- Programme and clean-feed monitoring receivers
- Explicitly labelled switcher, audio, graphics, timing and network dependencies in the production graph

### First deliverables

1. Adapter health and operating mode.
2. Capability discovery with unsupported actions clearly disabled.
3. Read-only endpoint inventory.
4. Timestamped, provenance-labelled observations.
5. A production topology view and dependency graph.
6. Failure injection for one camera path, followed by impact analysis.
7. An audit event recording the injected fault and the resulting diagnosis.

### Explicit non-goals for this slice

- No physical routing.
- No switcher cuts or transitions.
- No changes to NMOS resources.
- No writes to Kubernetes or MXL resources.
- No claim of real ST 2110, PTP or device telemetry.
- No AI-generated remediation execution.

## Acceptance criteria

- Simulation mode is visually and programmatically explicit.
- Disabled mode returns no invented inventory.
- All endpoints have stable IDs, direction, media type, format, health and observation timestamp.
- API endpoints require authenticated access.
- Unsupported write capabilities are reported unavailable.
- A simulated failure changes only simulator state and is auditable.
- UI labels never present simulated state as live facility state.
- The bridge can later be replaced by a real Zeus provider without changing the operator-facing inventory contract.

## Go-to-market proof

The first customer proof should be a mixed-vendor demonstration: NEXUS reads and correlates state from two independent control domains without replacing either. A second proof should demonstrate production portability between two simulated facility profiles. Only after those proofs should NEXUS claim cross-vendor orchestration as a differentiator.
