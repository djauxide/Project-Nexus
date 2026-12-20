import type { FastifyInstance } from 'fastify';

type BridgeMode = 'disabled' | 'simulation';

const SIMULATED_ENDPOINTS = [
  ...Array.from({ length: 10 }, (_, index) => ({
    id: `ob26-camera-${String(index + 1).padStart(2, '0')}`,
    label: `Camera ${String(index + 1).padStart(2, '0')}`,
    direction: 'sender',
    mediaType: 'video',
    transport: 'urn:x-nmos:transport:rtp',
    format: 'ST 2110-20',
    health: 'healthy',
  })),
  ...Array.from({ length: 2 }, (_, index) => ({
    id: `ob26-replay-${String(index + 1).padStart(2, '0')}`,
    label: `Replay ${String(index + 1).padStart(2, '0')}`,
    direction: 'sender',
    mediaType: 'video',
    transport: 'urn:x-nmos:transport:rtp',
    format: 'ST 2110-20',
    health: 'healthy',
  })),
  {
    id: 'ob26-pgm-monitor',
    label: 'Programme Monitor',
    direction: 'receiver',
    mediaType: 'video',
    transport: 'urn:x-nmos:transport:rtp',
    format: 'ST 2110-20',
    health: 'healthy',
  },
  {
    id: 'ob26-clean-monitor',
    label: 'Clean Feed Monitor',
    direction: 'receiver',
    mediaType: 'video',
    transport: 'urn:x-nmos:transport:rtp',
    format: 'ST 2110-20',
    health: 'healthy',
  },
] as const;

function bridgeConfig() {
  const baseUrl = process.env.ZEUS_BRIDGE_URL?.replace(/\/$/, '');
  const token = process.env.ZEUS_BRIDGE_TOKEN;
  return baseUrl && token ? { baseUrl, token } : null;
}

async function readZeusBridge(path: string): Promise<any> {
  const config = bridgeConfig();
  if (!config) throw new Error('Zeus read-only bridge is not configured');
  const response = await fetch(`${config.baseUrl}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${config.token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`Zeus bridge returned HTTP ${response.status}`);
  }
  return response.json();
}

function getMode(): BridgeMode {
  return process.env.NEXUS_ZEUS_MODE === 'simulation' ? 'simulation' : 'disabled';
}

export async function zeusRoutes(fastify: FastifyInstance) {
  const protectedRoute = { preHandler: [fastify.authenticate] };

  fastify.get('/api/v1/zeus/health', protectedRoute, async (_req, reply) => {
    const mode = getMode();
    if (mode === 'simulation') {
      return {
        service: 'nexus-zeus-adapter',
        mode,
        status: 'simulated',
        connected: false,
        hardwareControlEnabled: false,
        message: 'Simulation data only. No Zeus kernel or physical equipment is connected.',
        checkedAt: new Date().toISOString(),
      };
    }

    if (bridgeConfig()) {
      try {
        const bridge = await readZeusBridge('/v1/health');
        return {
          service: 'nexus-zeus-adapter',
          mode: 'live',
          status: 'connected',
          connected: true,
          hardwareControlEnabled: false,
          bridge,
          message: 'Read-only Zeus state bridge is reachable. Media endpoint discovery remains a separate NMOS integration.',
          checkedAt: new Date().toISOString(),
        };
      } catch (error) {
        reply.code(503);
        return {
          service: 'nexus-zeus-adapter',
          mode: 'live',
          status: 'degraded',
          connected: false,
          hardwareControlEnabled: false,
          message: error instanceof Error ? error.message : 'Unable to reach Zeus bridge',
          checkedAt: new Date().toISOString(),
        };
      }
    }

    return {
      service: 'nexus-zeus-adapter',
      mode: 'disabled',
      status: 'unconfigured',
      connected: false,
      hardwareControlEnabled: false,
      message: 'Zeus bridge is not configured. No live inventory is being reported.',
      checkedAt: new Date().toISOString(),
    };
  });

  fastify.get('/api/v1/zeus/capabilities', protectedRoute, async () => {
    const mode = getMode();
    if (mode === 'simulation') {
      return {
        mode,
        simulation: true,
        capabilities: [
          { id: 'inventory.read', available: true, source: 'simulator' },
          { id: 'topology.read', available: true, source: 'simulator' },
          { id: 'runbook.read', available: true, source: 'simulator' },
          { id: 'applicationPackages.read', available: true, source: 'simulator' },
          { id: 'route.write', available: false, source: 'safety-gate' },
          { id: 'hardware.control', available: false, source: 'safety-gate' },
        ],
      };
    }

    if (bridgeConfig()) {
      try {
        const bridge = await readZeusBridge('/v1/capabilities');
        return {
          mode: 'live',
          simulation: false,
          capabilities: [
            ...(bridge.capabilities ?? []).map((item: { id: string; available: boolean }) => ({
              id: item.id,
              available: item.available,
              source: 'zeus-readonly-bridge',
            })),
            { id: 'mediaInventory.read', available: false, source: 'nmos-adapter-not-configured' },
            { id: 'route.write', available: false, source: 'safety-gate' },
            { id: 'hardware.control', available: false, source: 'safety-gate' },
          ],
        };
      } catch {
        return { mode: 'degraded', simulation: false, capabilities: [] };
      }
    }

    return { mode: 'disabled', simulation: false, capabilities: [] };
  });

  fastify.get('/api/v1/zeus/topology', protectedRoute, async () => {
    const mode = getMode();
    if (mode !== 'simulation') {
      return {
        mode,
        simulation: false,
        nodes: [],
        edges: [],
        message: 'No live Zeus topology provider is configured.',
      };
    }

    const nodes = [
      ...SIMULATED_ENDPOINTS.map(endpoint => ({
        id: endpoint.id,
        label: endpoint.label,
        kind: endpoint.direction === 'sender' ? 'source' : 'destination',
        domain: 'media',
      })),
      { id: 'ob26-switcher', label: 'Production Switcher', kind: 'processor', domain: 'video' },
      { id: 'ob26-audio', label: 'Yamaha CL5 Audio', kind: 'processor', domain: 'audio' },
      { id: 'ob26-graphics', label: 'Graphics & Keying', kind: 'processor', domain: 'graphics' },
      { id: 'ob26-multiviewer', label: 'Multiviewer', kind: 'processor', domain: 'monitoring' },
    ];

    const edges = [
      ...SIMULATED_ENDPOINTS
        .filter(endpoint => endpoint.direction === 'sender')
        .map(endpoint => ({ id: endpoint.id + '-to-switcher', from: endpoint.id, to: 'ob26-switcher', label: 'ST 2110-20' })),
      { id: 'switcher-to-pgm', from: 'ob26-switcher', to: 'ob26-pgm-monitor', label: 'Programme' },
      { id: 'switcher-to-clean', from: 'ob26-switcher', to: 'ob26-clean-monitor', label: 'Clean feed' },
      { id: 'graphics-to-switcher', from: 'ob26-graphics', to: 'ob26-switcher', label: 'Key / Fill' },
      { id: 'audio-to-switcher', from: 'ob26-audio', to: 'ob26-switcher', label: 'Audio embed' },
      { id: 'switcher-to-multiviewer', from: 'ob26-switcher', to: 'ob26-multiviewer', label: 'Monitoring' },
    ];

    return {
      mode,
      simulation: true,
      observedAt: new Date().toISOString(),
      nodes,
      edges,
    };
  });

  fastify.get('/api/v1/zeus/endpoints', protectedRoute, async () => {
    const mode = getMode();
    if (mode !== 'simulation') {
      return {
        mode: bridgeConfig() ? 'live' : 'disabled',
        simulation: false,
        endpoints: [],
        message: bridgeConfig()
          ? 'ZeusRunbook and NAP state are available through the bridge; media endpoints require the separate NMOS IS-04 adapter.'
          : 'No live media endpoint provider is configured.',
      };
    }

    return {
      mode,
      simulation: true,
      observedAt: new Date().toISOString(),
      endpoints: SIMULATED_ENDPOINTS,
    };
  });

  fastify.get('/api/v1/zeus/runbooks', protectedRoute, async (_req, reply) => {
    if (getMode() === 'simulation') return { mode: 'simulation', simulation: true, count: 1, items: [{ name: 'ob26-sports-production', namespace: 'simulation', eventClass: 'sports', phase: 'Simulated', activeNAPs: ['switcher', 'audio', 'graphics', 'replay'], placements: [{ name: 'switcher', nap: 'ob26-switcher-nap' }, { name: 'audio', nap: 'ob26-audio-nap' }, { name: 'graphics', nap: 'ob26-graphics-nap' }, { name: 'replay', nap: 'ob26-replay-nap' }] }] };
    if (!bridgeConfig()) return { mode: 'disabled', items: [] };
    try {
      return { mode: 'live', ...(await readZeusBridge('/v1/runbooks')) };
    } catch (error) {
      reply.code(503);
      return { mode: 'degraded', error: error instanceof Error ? error.message : 'Zeus bridge unavailable' };
    }
  });

  fastify.get('/api/v1/zeus/application-packages', protectedRoute, async (_req, reply) => {
    if (getMode() === 'simulation') return { mode: 'simulation', simulation: true, count: 4, items: [{ name: 'ob26-switcher-nap', phase: 'Simulated', observedGeneration: 1 }, { name: 'ob26-audio-nap', phase: 'Simulated', observedGeneration: 1 }, { name: 'ob26-graphics-nap', phase: 'Simulated', observedGeneration: 1 }, { name: 'ob26-replay-nap', phase: 'Simulated', observedGeneration: 1 }] };
    if (!bridgeConfig()) return { mode: 'disabled', items: [] };
    try {
      return { mode: 'live', ...(await readZeusBridge('/v1/application-packages')) };
    } catch (error) {
      reply.code(503);
      return { mode: 'degraded', error: error instanceof Error ? error.message : 'Zeus bridge unavailable' };
    }
  });
}
