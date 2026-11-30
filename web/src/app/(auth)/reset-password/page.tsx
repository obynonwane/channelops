'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AuthPage, ErrorBanner } from '../../../components/AuthShell';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!token) {
    return (
      <AuthPage>
        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M12 8v5M12 16v.5" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" />
              <circle cx="12" cy="12" r="9" stroke="#DC2626" strokeWidth="1.5" />
            </svg>
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em' }}>Link expired</h1>
          <p style={{ fontSize: 14, color: '#475569', margin: '0 0 24px', lineHeight: 1.6 }}>
            This reset link is invalid or has already been used.
          </p>
          <Link
            href="/forgot-password"
            style={{ color: 'var(--color-brand)', fontSize: 13, textDecoration: 'none', fontWeight: 600 }}
          >
            Request a new link →
          </Link>
        </div>
      </AuthPage>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/auth/reset-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: password, token }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { message?: string }).message ?? 'Reset failed');
      }
      router.push('/sign-in?reset=1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage>
      <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 4px' }}>Set a new password</h1>
      <p style={{ fontSize: 14, color: '#475569', margin: '0 0 28px' }}>Must be at least 8 characters.</p>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>
            New password
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
            placeholder="At least 8 characters"
            autoComplete="new-password"
            autoFocus
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F172A' }}>
            Confirm password
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="input"
            placeholder="Repeat your new password"
            autoComplete="new-password"
          />
        </div>

        <ErrorBanner message={error} />

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary"
          style={{ justifyContent: 'center', padding: '11px 16px', marginTop: 4, fontSize: 14, borderRadius: 8 }}
        >
          {loading ? 'Saving…' : 'Set new password →'}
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

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
