import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';

type Endpoint = {
  id: string;
  label: string;
  direction: 'sender' | 'receiver';
  mediaType: string;
  transport: string;
  format: string;
  health: string;
};

type TopologyNode = { id: string; label: string; kind: string; domain: string };
type TopologyEdge = { id: string; from: string; to: string; label: string };

type BridgeHealth = {
  service: string;
  mode: 'disabled' | 'simulation' | 'live';
  status: string;
  connected: boolean;
  hardwareControlEnabled: boolean;
  message: string;
  checkedAt: string;
};

const API_BASE = (process.env.REACT_APP_API_URL ?? '').replace(/\/$/, '');

const panel: React.CSSProperties = {
  background: '#111923',
  border: '1px solid #263647',
  borderRadius: 8,
  padding: 16,
};

const label: React.CSSProperties = {
  color: '#8297a9',
  fontSize: 11,
  letterSpacing: '0.09em',
  textTransform: 'uppercase',
};

export function Orchestration() {
  const { token } = useAuth();
  const [health, setHealth] = useState<BridgeHealth | null>(null);
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [capabilities, setCapabilities] = useState<Array<{id:string;available:boolean;source:string}>>([]);
  const [nodes, setNodes] = useState<TopologyNode[]>([]);
  const [edges, setEdges] = useState<TopologyEdge[]>([]);
  const [runbooks, setRunbooks] = useState<Array<Record<string, any>>>([]);
  const [packages, setPackages] = useState<Array<Record<string, any>>>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      const headers = { Authorization: `Bearer ${token ?? ''}` };
      try {
        const [h, e, c, t, r, p] = await Promise.all([
          fetch(`${API_BASE}/api/v1/zeus/health`, { headers }),
          fetch(`${API_BASE}/api/v1/zeus/endpoints`, { headers }),
          fetch(`${API_BASE}/api/v1/zeus/capabilities`, { headers }),
          fetch(`${API_BASE}/api/v1/zeus/topology`, { headers }),
          fetch(`${API_BASE}/api/v1/zeus/runbooks`, { headers }),
          fetch(`${API_BASE}/api/v1/zeus/application-packages`, { headers }),
        ]);
        if ([h, e, c, t, r, p].some(response => response.status === 401)) {
          throw new Error('Your session is not authorised for the orchestration API. Sign in again to refresh your session.');
        }
        if (![h, e, c, t, r, p].every(response => response.ok)) {
          throw new Error('The NEXUS API did not return a successful response. Check API availability and the configured API URL.');
        }
        const [healthData, endpointData, capabilityData, topologyData, runbookData, packageData] = await Promise.all([
          h.json(), e.json(), c.json(), t.json(), r.json(), p.json(),
        ]);
        if (!active) return;
        setHealth(healthData);
        setEndpoints(endpointData.endpoints ?? []);
        setCapabilities(capabilityData.capabilities ?? []);
        setNodes(topologyData.nodes ?? []);
        setEdges(topologyData.edges ?? []);
        setRunbooks(runbookData.items ?? []);
        setPackages(packageData.items ?? []);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load orchestration state.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [token]);

  const senders = useMemo(() => endpoints.filter(item => item.direction === 'sender').length, [endpoints]);
  const receivers = useMemo(() => endpoints.filter(item => item.direction === 'receiver').length, [endpoints]);
  const simulation = health?.mode === 'simulation';

  return (
    <main style={{ minHeight: '100%', background: '#080d13', color: '#e6f0f7', padding: '24px', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ maxWidth: 1180, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <div style={{ ...label, color: '#45c8f5' }}>NEXUS ONE / CONTROL PLANE</div>
            <h1 style={{ margin: '8px 0 4px', fontSize: 28 }}>Production orchestration</h1>
            <p style={{ color: '#8da2b4', margin: 0 }}>OB26 facility twin · Zeus bridge · read-only integration slice</p>
          </div>
          <div style={{ ...panel, minWidth: 190 }}>
            <div style={label}>Bridge status</div>
            <div style={{ marginTop: 8, fontSize: 17, fontWeight: 700, color: simulation ? '#ffd166' : health?.connected ? '#55d6a6' : '#ffbd69' }}>
              {loading ? 'CHECKING…' : error ? 'UNAVAILABLE' : simulation ? 'SIMULATION' : health?.status?.toUpperCase() ?? 'UNKNOWN'}
            </div>
            <div style={{ color: '#8297a9', fontSize: 11, marginTop: 5 }}>{health?.mode ?? 'No response yet'}</div>
          </div>
        </div>

        {simulation && (
          <div style={{ marginTop: 18, padding: '12px 14px', border: '1px solid #8c6a2c', background: '#241d10', borderRadius: 7, color: '#f5d58c', fontSize: 13 }}>
            SIMULATION DATA — this inventory is generated by the NEXUS simulator. No Zeus kernel or physical broadcast equipment is connected.
          </div>
        )}

        {error && (
          <div role="alert" style={{ marginTop: 18, padding: 14, border: '1px solid #8e4141', background: '#271515', borderRadius: 7, color: '#ffb4b4' }}>
            {error}
          </div>
        )}

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginTop: 20 }}>
          {[
            ['Discovered endpoints', endpoints.length],
            ['Senders', senders],
            ['Receivers', receivers],
            ['Writable capabilities', capabilities.filter(item => item.available && /write|control/.test(item.id)).length],
          ].map(([name, value]) => (
            <div key={name} style={panel}>
              <div style={label}>{name}</div>
              <div style={{ fontSize: 30, fontWeight: 700, marginTop: 7 }}>{loading ? '—' : value}</div>
            </div>
          ))}
        </section>

        <section style={{ ...panel, marginTop: 14 }}>
          <div style={label}>Production dependency model</div>
          <h2 style={{ margin: '5px 0 6px', fontSize: 17 }}>OB26 signal topology</h2>
          <p style={{ margin: '0 0 14px', color: '#8297a9', fontSize: 12 }}>Logical relationships for impact analysis. This is a simulated topology, not a verified physical wiring or multicast map.</p>
          {nodes.length === 0 ? (
            <p style={{ color: '#8297a9', fontSize: 12 }}>No topology is available from the configured provider.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
              {[
                { title: 'Sources', items: nodes.filter(node => node.kind === 'source') },
                { title: 'Processing', items: nodes.filter(node => node.kind === 'processor') },
                { title: 'Destinations', items: nodes.filter(node => node.kind === 'destination') },
              ].map(group => (
                <div key={group.title} style={{ background: '#0b121a', border: '1px solid #263647', borderRadius: 6, padding: 11 }}>
                  <div style={label}>{group.title} · {group.items.length}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 9 }}>
                    {group.items.map(node => (
                      <div key={node.id} style={{ border: '1px solid #263647', borderRadius: 4, padding: '7px 8px', fontSize: 11 }}>
                        <strong>{node.label}</strong>
                        <div style={{ color: '#8297a9', marginTop: 3 }}>{node.domain} · {node.id}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 14, borderTop: '1px solid #263647', paddingTop: 10 }}>
            <div style={label}>Dependency edges · {edges.length}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 6, marginTop: 8 }}>
              {edges.map(edge => (
                <div key={edge.id} style={{ fontSize: 11, color: '#b4c4d1', background: '#0b121a', borderRadius: 4, padding: '7px 8px' }}>
                  {edge.from} <span style={{ color: '#45c8f5' }}>→</span> {edge.to}
                  <div style={{ color: '#8297a9', marginTop: 3 }}>{edge.label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14, marginTop: 14 }}>
          <div style={panel}>
            <div style={label}>ZeusRunbook state</div>
            <h2 style={{ margin: '5px 0 12px', fontSize: 17 }}>Production runbooks</h2>
            {runbooks.length === 0 ? <p style={{ color: '#8297a9', fontSize: 12 }}>No runbooks reported by the configured provider.</p> : runbooks.map((item, index) => (
              <div key={item.uid ?? item.name ?? index} style={{ padding: '10px 0', borderBottom: '1px solid #263647' }}>
                <strong style={{ fontSize: 12 }}>{item.name ?? 'Unnamed runbook'}</strong>
                <div style={{ display: 'flex', gap: 8, marginTop: 5, color: '#8297a9', fontSize: 11 }}>
                  <span>{item.eventClass ?? 'No event class'}</span>
                  <span>·</span>
                  <span style={{ color: item.phase === 'Live' ? '#55d6a6' : '#ffd166' }}>{item.phase ?? 'Unknown'}</span>
                </div>
                <div style={{ color: '#8297a9', fontSize: 11, marginTop: 4 }}>{(item.activeNAPs ?? item.placements?.map((placement: any) => placement.name) ?? []).join(', ') || 'No active NAPs'}</div>
              </div>
            ))}
          </div>
          <div style={panel}>
            <div style={label}>ZeusApplicationPackage state</div>
            <h2 style={{ margin: '5px 0 12px', fontSize: 17 }}>Application packages</h2>
            {packages.length === 0 ? <p style={{ color: '#8297a9', fontSize: 12 }}>No application packages reported by the configured provider.</p> : packages.map((item, index) => (
              <div key={item.uid ?? item.name ?? index} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '9px 0', borderBottom: '1px solid #263647', fontSize: 12 }}>
                <span style={{ color: '#b4c4d1' }}>{item.name ?? 'Unnamed package'}</span>
                <span style={{ color: item.phase === 'Validated' ? '#55d6a6' : '#ffd166' }}>{item.phase ?? 'Unknown'}</span>
              </div>
            ))}
          </div>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) minmax(260px,1fr)', gap: 14, marginTop: 14 }}>
          <div style={panel}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 14 }}>
              <div>
                <div style={label}>Facility inventory</div>
                <h2 style={{ margin: '5px 0 0', fontSize: 17 }}>OB26 signal endpoints</h2>
              </div>
              <span style={{ color: '#8297a9', fontSize: 11 }}>{simulation ? 'SIMULATED' : 'LIVE PROVIDER'}</span>
            </div>
            {loading ? <p style={{ color: '#8297a9' }}>Loading inventory…</p> : endpoints.length === 0 ? (
              <p style={{ color: '#8297a9', lineHeight: 1.6 }}>No endpoints have been reported. This is intentional when the bridge is disabled; NEXUS will not invent a live facility inventory.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, textAlign: 'left' }}>
                  <thead><tr>{['Endpoint','Direction','Media','Format','Health'].map(v => <th key={v} style={{ ...label, padding: '9px 8px', borderBottom: '1px solid #263647' }}>{v}</th>)}</tr></thead>
                  <tbody>
                    {endpoints.map(item => (
                      <tr key={item.id}>
                        <td style={{ padding: '11px 8px', borderBottom: '1px solid #1d2a36' }}><strong>{item.label}</strong><div style={{ color: '#6f8497', marginTop: 3 }}>{item.id}</div></td>
                        <td style={{ padding: '11px 8px', borderBottom: '1px solid #1d2a36', color: '#b4c4d1' }}>{item.direction}</td>
                        <td style={{ padding: '11px 8px', borderBottom: '1px solid #1d2a36', color: '#b4c4d1' }}>{item.mediaType}</td>
                        <td style={{ padding: '11px 8px', borderBottom: '1px solid #1d2a36', color: '#b4c4d1' }}>{item.format}</td>
                        <td style={{ padding: '11px 8px', borderBottom: '1px solid #1d2a36', color: item.health === 'healthy' ? '#55d6a6' : '#ffbd69' }}>{item.health}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={panel}>
              <div style={label}>Control safety</div>
              <h2 style={{ fontSize: 17, margin: '5px 0 12px' }}>Write operations</h2>
              <div style={{ color: '#55d6a6', fontSize: 13, fontWeight: 700 }}>DISABLED</div>
              <p style={{ color: '#8da2b4', fontSize: 12, lineHeight: 1.6 }}>No physical routing, switcher, NMOS or MXL changes can be initiated through this integration slice.</p>
              <div style={{ borderTop: '1px solid #263647', paddingTop: 10, color: '#8297a9', fontSize: 11 }}>Hardware control: {health?.hardwareControlEnabled ? 'enabled' : 'not enabled'}</div>
            </div>
            <div style={panel}>
              <div style={label}>Available capabilities</div>
              {capabilities.length === 0 ? <p style={{ color: '#8297a9', fontSize: 12 }}>No capability provider response.</p> : capabilities.map(item => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '9px 0', borderBottom: '1px solid #1d2a36', fontSize: 12 }}>
                  <span style={{ color: '#b4c4d1' }}>{item.id}</span>
                  <span style={{ color: item.available ? '#55d6a6' : '#ffbd69' }}>{item.available ? 'AVAILABLE' : 'BLOCKED'}</span>
                </div>
              ))}
            </div>
            <div style={{ ...panel, color: '#8297a9', fontSize: 11, lineHeight: 1.6 }}>
              {health?.message ?? 'Bridge health message will appear here.'}
              {health?.checkedAt && <div style={{ marginTop: 8 }}>Checked: {new Date(health.checkedAt).toLocaleString()}</div>}
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
}
