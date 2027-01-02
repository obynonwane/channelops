'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AuthPage, ErrorBanner } from '../../../components/AuthShell';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

export default function SsoPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/auth/saml/discover?email=${encodeURIComponent(email)}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? 'No SSO configured for this email domain');
      }
      const { loginUrl } = (await res.json()) as { orgId: string; loginUrl: string };
      window.location.href = `${API}${loginUrl}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage>
      <div style={{ textAlign: 'center', marginBottom: 28 }}>
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            background: 'var(--color-brand-light)',
            border: '1px solid var(--color-brand-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
            <rect x="3" y="11" width="18" height="11" rx="2" stroke="var(--color-brand)" strokeWidth="1.6" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" stroke="var(--color-brand)" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="12" cy="16" r="1.5" fill="var(--color-brand)" />
          </svg>
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 4px' }}>Sign in with SSO</h1>
        <p style={{ fontSize: 14, color: '#475569', margin: 0 }}>
          Enter your work email and we'll redirect you to your identity provider.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>
            Work email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input"
            placeholder="ada@company.com"
            autoComplete="email"
            autoFocus
          />
        </div>

        <ErrorBanner message={error} />

        <button
          type="submit"
          disabled={loading || !email.trim()}
          className="btn btn-primary"
          style={{ justifyContent: 'center', padding: '11px 16px', fontSize: 14, borderRadius: 8 }}
        >
          {loading ? 'Looking up…' : 'Continue with SSO →'}
        </button>
      </form>

      <p style={{ textAlign: 'center', fontSize: 13, color: '#94A3B8', marginTop: 24 }}>
        <Link href="/sign-in" style={{ color: '#475569', textDecoration: 'none' }}>
          ← Back to sign in
        </Link>
      </p>
    </AuthPage>
  );
}
