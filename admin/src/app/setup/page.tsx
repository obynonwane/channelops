'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';

const INPUT: React.CSSProperties = {
  display: 'block',
  width: '100%',
  padding: '0.6rem 0.75rem',
  border: '1px solid #D1CEC9',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
  marginTop: 6,
};

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? '';

function SetupForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') ?? '';

  const [info, setInfo] = useState<{ name: string; email: string; role: string } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) {
      setLoadError('No invite token found in this link.');
      return;
    }
    void fetch(`${API_URL}/admin/auth/setup?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = (await r.json()) as { name?: string; email?: string; role?: string; error?: string };
        if (!r.ok) {
          setLoadError(d.error ?? 'Invalid or expired invite link.');
          return;
        }
        setInfo({ name: d.name ?? '', email: d.email ?? '', role: d.role ?? '' });
        setTimeout(() => passwordRef.current?.focus(), 50);
      })
      .catch(() => setLoadError('Could not reach the server. Try again.'));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/admin/auth/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Setup failed.');
        return;
      }
      setDone(true);
      setTimeout(() => router.push('/login'), 2500);
    } catch {
      setError('Network error — check your connection.');
    } finally {
      setSubmitting(false);
    }
  }

  const roleLabel: Record<string, string> = {
    super_admin: 'Super Admin',
    support: 'Support',
    growth: 'Growth',
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F7F6F3',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          background: '#fff',
          border: '1px solid #E5E3DF',
          borderRadius: 10,
          padding: '2.5rem',
          width: 400,
          boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
        }}
      >
        <div style={{ marginBottom: '1.75rem' }}>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#C84000', letterSpacing: '-0.02em', marginBottom: 4 }}>
            ChannelOps Admin
          </div>
          <div style={{ fontSize: 13, color: '#888' }}>Account setup</div>
        </div>

        {loadError ? (
          <div>
            <div
              style={{
                background: '#FFF5F5',
                border: '1px solid #FECACA',
                borderRadius: 8,
                padding: '1rem 1.25rem',
                fontSize: 14,
                color: '#B91C1C',
                marginBottom: '1rem',
              }}
            >
              {loadError}
            </div>
            <a
              href="/login"
              style={{ display: 'block', textAlign: 'center', fontSize: 13, color: '#888', textDecoration: 'none' }}
            >
              Back to sign in
            </a>
          </div>
        ) : !info ? (
          <div style={{ color: '#888', fontSize: 13 }}>Verifying your invite link…</div>
        ) : done ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 40, marginBottom: '0.75rem' }}>✓</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: '0.5rem' }}>Account ready</div>
            <div style={{ fontSize: 13, color: '#666' }}>Redirecting you to sign in…</div>
          </div>
        ) : (
          <>
            <div
              style={{
                background: '#F7F6F3',
                borderRadius: 8,
                padding: '0.9rem 1rem',
                marginBottom: '1.5rem',
                fontSize: 13,
              }}
            >
              <div style={{ fontWeight: 600, color: '#0F0E0C', marginBottom: 4 }}>{info.name}</div>
              <div style={{ color: '#666', marginBottom: 2 }}>{info.email}</div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  color: '#C84000',
                  textTransform: 'uppercase',
                }}
              >
                {roleLabel[info.role] ?? info.role}
              </div>
            </div>
            <form onSubmit={(e) => void handleSubmit(e)}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>
                  Choose a password
                  <span style={{ fontWeight: 400, color: '#999', marginLeft: 6, fontSize: 12 }}>min 12 characters</span>
                </label>
                <input
                  ref={passwordRef}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="••••••••••••"
                  style={INPUT}
                />
              </div>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>
                  Confirm password
                </label>
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  autoComplete="new-password"
                  placeholder="••••••••••••"
                  style={INPUT}
                />
              </div>
              {error && <p style={{ color: '#C84000', fontSize: 13, margin: '0 0 1rem', lineHeight: 1.4 }}>{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '0.65rem',
                  background: '#C84000',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                  letterSpacing: '-0.01em',
                }}
              >
                {submitting ? 'Setting up…' : 'Set up account'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default function SetupPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            background: '#F7F6F3',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#888',
            fontSize: 14,
          }}
        >
          Loading…
        </div>
      }
    >
      <SetupForm />
    </Suspense>
  );
}
