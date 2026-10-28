'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        setError(data['error'] ?? 'Login failed');
        return;
      }
      router.push('/orgs');
    } catch {
      setError('Network error — check your connection');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#F7F6F3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 10, padding: '2.5rem', width: 360, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
        <div style={{ marginBottom: '1.75rem' }}>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#C84000', letterSpacing: '-0.02em', marginBottom: 4 }}>
            ChannelOps Admin
          </div>
          <div style={{ fontSize: 13, color: '#888' }}>Internal platform management</div>
        </div>
        <form onSubmit={handleSubmit}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color: '#333' }}>
            Admin password
          </label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            autoFocus
            placeholder="Enter admin password"
            style={{
              display: 'block',
              width: '100%',
              padding: '0.6rem 0.75rem',
              border: '1px solid #D1CEC9',
              borderRadius: 6,
              fontSize: 14,
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
          {error && (
            <p style={{ color: '#C84000', fontSize: 13, margin: '0.5rem 0 0', lineHeight: 1.4 }}>{error}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            style={{
              marginTop: '1.25rem',
              width: '100%',
              padding: '0.65rem',
              background: '#C84000',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
              letterSpacing: '-0.01em',
            }}
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
