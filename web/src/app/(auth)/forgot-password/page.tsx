'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AuthPage, ErrorBanner } from '../../../components/AuthShell';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/auth/request-password-reset`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, redirectTo: `${window.location.origin}/reset-password` }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { message?: string }).message ?? 'Request failed');
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthPage>
        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: '#F0FDF4',
              border: '1px solid #BBF7D0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M5 12l5 5L20 7" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em' }}>
            Check your email
          </h1>
          <p style={{ fontSize: 14, color: '#475569', margin: '0 0 8px', lineHeight: 1.6 }}>
            If <strong>{email}</strong> has an account, we've sent a password reset link. It expires in 1 hour.
          </p>
          <p style={{ fontSize: 13, color: '#94A3B8', margin: '0 0 28px' }}>Didn't get it? Check your spam folder.</p>
          <Link
            href="/sign-in"
            style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 600 }}
          >
            ← Back to sign in
          </Link>
        </div>
      </AuthPage>
    );
  }

  return (
    <AuthPage>
      <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 4px' }}>
        Reset your password
      </h1>
      <p style={{ fontSize: 14, color: '#475569', margin: '0 0 28px' }}>
        Enter your email and we'll send you a reset link.
      </p>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>
            Email address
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
          disabled={loading}
          className="btn btn-primary"
          style={{ justifyContent: 'center', padding: '11px 16px', marginTop: 4, fontSize: 14, borderRadius: 8 }}
        >
          {loading ? 'Sending…' : 'Send reset link →'}
        </button>
      </form>

      <p style={{ textAlign: 'center', fontSize: 13, color: '#475569', marginTop: 24 }}>
        <Link href="/sign-in" style={{ color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 600 }}>
          ← Back to sign in
        </Link>
      </p>
    </AuthPage>
  );
}
