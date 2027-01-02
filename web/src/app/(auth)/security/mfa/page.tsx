'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AuthPage, ErrorBanner } from '../../../../components/AuthShell';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function post(path: string, body: object): Promise<void> {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { message?: string }).message ?? 'Verification failed');
  }
}

export default function MfaPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [usingBackup, setUsingBackup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const cleaned = code.trim().replace(/\s/g, '');
      await post(usingBackup ? '/api/auth/two-factor/verify-backup-code' : '/api/auth/two-factor/verify-totp', {
        code: cleaned,
      });
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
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
            <rect x="5" y="11" width="14" height="10" rx="2" stroke="var(--color-brand)" strokeWidth="1.6" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="var(--color-brand)" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 4px' }}>
          Two-factor authentication
        </h1>
        <p style={{ fontSize: 14, color: '#475569', margin: 0 }}>
          {usingBackup
            ? 'Enter one of your 10-character backup codes.'
            : 'Enter the 6-digit code from your authenticator app.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <input
          key={usingBackup ? 'backup' : 'totp'}
          type="text"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="input"
          placeholder={usingBackup ? 'xxxxxxxxxx' : '000 000'}
          autoComplete="one-time-code"
          inputMode={usingBackup ? 'text' : 'numeric'}
          maxLength={usingBackup ? 10 : 6}
          autoFocus
          style={{ letterSpacing: '0.18em', fontSize: 20, textAlign: 'center', padding: '12px 16px' }}
        />

        <ErrorBanner message={error} />

        <button
          type="submit"
          disabled={loading || code.trim().length === 0}
          className="btn btn-primary"
          style={{ justifyContent: 'center', padding: '11px 16px', fontSize: 14, borderRadius: 8 }}
        >
          {loading ? 'Verifying…' : 'Verify →'}
        </button>
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 24 }}>
        <button
          type="button"
          onClick={() => {
            setUsingBackup((v) => !v);
            setCode('');
            setError('');
          }}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-brand)',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: 13,
            padding: 0,
          }}
        >
          {usingBackup ? 'Use authenticator app instead' : 'Use a backup code instead'}
        </button>
        <Link href="/sign-in" style={{ fontSize: 13, color: '#94A3B8', textDecoration: 'none' }}>
          ← Back to sign in
        </Link>
      </div>
    </AuthPage>
  );
}
