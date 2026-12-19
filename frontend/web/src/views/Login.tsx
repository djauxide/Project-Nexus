import React, { FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

type Role = 'VIEWER' | 'OPERATOR' | 'ENGINEER' | 'TRAINER';
const API_BASE = (process.env.REACT_APP_API_URL ?? '').replace(/\/$/, '');

export function Login() {
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (isAuthenticated) return <Navigate to="/multiviewer" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Sign-in failed.');
      const role = String(data.role).toUpperCase() as Role;
      if (!['VIEWER', 'OPERATOR', 'ENGINEER', 'TRAINER'].includes(role)) {
        throw new Error('The API returned an unsupported role.');
      }
      login(role, String(data.userId), String(data.token));
      navigate('/orchestration', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Check the API connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#080d13', color: '#e6f0f7', fontFamily: 'Inter, system-ui, sans-serif', padding: 20 }}>
      <form onSubmit={submit} style={{ width: '100%', maxWidth: 390, background: '#111923', border: '1px solid #263647', borderRadius: 10, padding: 26, boxSizing: 'border-box' }}>
        <div style={{ color: '#45c8f5', fontSize: 11, letterSpacing: '0.12em', fontWeight: 700 }}>NEXUS ONE</div>
        <h1 style={{ fontSize: 25, margin: '8px 0 5px' }}>Operator sign in</h1>
        <p style={{ color: '#8297a9', fontSize: 13, lineHeight: 1.5, margin: '0 0 22px' }}>Authenticate with your NEXUS account to access facility inventory and orchestration controls.</p>
        <label style={{ display: 'block', color: '#a8bac8', fontSize: 12, marginBottom: 6 }} htmlFor="nexus-username">Username</label>
        <input id="nexus-username" autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 5, border: '1px solid #34495b', background: '#09121b', color: '#fff', marginBottom: 15 }} />
        <label style={{ display: 'block', color: '#a8bac8', fontSize: 12, marginBottom: 6 }} htmlFor="nexus-password">Password</label>
        <input id="nexus-password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 5, border: '1px solid #34495b', background: '#09121b', color: '#fff', marginBottom: 16 }} />
        {error && <div role="alert" style={{ background: '#271515', border: '1px solid #8e4141', borderRadius: 5, color: '#ffb4b4', padding: 10, fontSize: 12, marginBottom: 14 }}>{error}</div>}
        <button type="submit" disabled={busy} style={{ width: '100%', padding: 12, border: 0, borderRadius: 5, background: busy ? '#31566a' : '#45c8f5', color: '#061018', fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}>{busy ? 'AUTHENTICATING…' : 'SIGN IN'}</button>
        <div style={{ color: '#64798b', fontSize: 11, marginTop: 16 }}>Session tokens are held in application memory and are not persisted by this sign-in screen.</div>
      </form>
    </main>
  );
}
