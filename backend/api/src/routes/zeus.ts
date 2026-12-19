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

function getMode(): BridgeMode {
  return process.env.NEXUS_ZEUS_MODE === 'simulation' ? 'simulation' : 'disabled';
}

export async function zeusRoutes(fastify: FastifyInstance) {
  const protectedRoute = { preHandler: [fastify.authenticate] };

  fastify.get('/api/v1/zeus/health', protectedRoute, async () => {
    const mode = getMode();
    return {
      service: 'nexus-zeus-adapter',
      mode,
      status: mode === 'simulation' ? 'simulated' : 'unconfigured',
      connected: false,
      hardwareControlEnabled: false,
      message: mode === 'simulation'
        ? 'Simulation data only. No Zeus kernel or physical equipment is connected.'
        : 'Zeus bridge is not configured. No live inventory is being reported.',
      checkedAt: new Date().toISOString(),
    };
  });

  fastify.get('/api/v1/zeus/capabilities', protectedRoute, async () => {
    const mode = getMode();
    if (mode !== 'simulation') {
      return { mode, simulation: false, capabilities: [] };
    }

    return {
      mode,
      simulation: true,
      capabilities: [
        { id: 'inventory.read', available: true, source: 'simulator' },
        { id: 'topology.read', available: true, source: 'simulator' },
        { id: 'runbook.read', available: false, source: 'not-connected' },
        { id: 'route.write', available: false, source: 'safety-gate' },
        { id: 'hardware.control', available: false, source: 'safety-gate' },
      ],
    };
  });

  fastify.get('/api/v1/zeus/endpoints', protectedRoute, async () => {
    const mode = getMode();
    if (mode !== 'simulation') {
      return {
        mode,
        simulation: false,
        endpoints: [],
        message: 'No live Zeus endpoint provider is configured.',
      };
    }

    return {
      mode,
      simulation: true,
      observedAt: new Date().toISOString(),
      endpoints: SIMULATED_ENDPOINTS,
    };
  });
}
