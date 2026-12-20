import Fastify from 'fastify';
import { zeusRoutes } from './zeus';

async function makeServer() {
  const app = Fastify();
  (app as any).decorate('authenticate', async (request: any, reply: any) => {
    if (request.headers.authorization !== 'Bearer signed-test-token') {
      reply.code(401).send({ error: 'Unauthorized' });
    }
  });
  await app.register(zeusRoutes);
  await app.ready();
  return app;
}

describe('NEXUS Zeus read-only bridge routes', () => {
  afterEach(() => {
    delete process.env.NEXUS_ZEUS_MODE;
  });

  it('requires authentication for endpoint inventory', async () => {
    const app = await makeServer();
    const response = await app.inject({ method: 'GET', url: '/api/v1/zeus/endpoints' });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('does not invent inventory when bridge is disabled', async () => {
    delete process.env.NEXUS_ZEUS_MODE;
    const app = await makeServer();
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/zeus/endpoints',
      headers: { authorization: 'Bearer signed-test-token' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().endpoints).toEqual([]);
    expect(response.json().simulation).toBe(false);
    await app.close();
  });

  it('returns explicitly simulated OB26 inventory and topology', async () => {
    process.env.NEXUS_ZEUS_MODE = 'simulation';
    const app = await makeServer();
    const headers = { authorization: 'Bearer signed-test-token' };
    const inventory = await app.inject({ method: 'GET', url: '/api/v1/zeus/endpoints', headers });
    const topology = await app.inject({ method: 'GET', url: '/api/v1/zeus/topology', headers });

    expect(inventory.statusCode).toBe(200);
    expect(inventory.json().simulation).toBe(true);
    expect(inventory.json().endpoints).toHaveLength(14);
    expect(topology.statusCode).toBe(200);
    expect(topology.json().simulation).toBe(true);
    expect(topology.json().nodes.length).toBeGreaterThan(14);
    expect(topology.json().edges.length).toBeGreaterThan(0);
    await app.close();
  });

  it('never advertises physical write capabilities', async () => {
    process.env.NEXUS_ZEUS_MODE = 'simulation';
    const app = await makeServer();
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/zeus/capabilities',
      headers: { authorization: 'Bearer signed-test-token' },
    });
    expect(response.statusCode).toBe(200);
    const capabilities = response.json().capabilities;
    expect(capabilities.find((item: any) => item.id === 'route.write').available).toBe(false);
    expect(capabilities.find((item: any) => item.id === 'hardware.control').available).toBe(false);
    await app.close();
  });
});
