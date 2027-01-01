'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { AuthShell, Banner, FormField, TextBox } from '@/components/ui';
import { ConfirmPasswordSubmit } from '../../components/ConfirmPasswordSubmit';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? '';

function ResetForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') ?? '';

  const [info, setInfo] = useState<{ name: string; email: string } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) {
      setLoadError('No reset token found in this link.');
      return;
    }
    void fetch(`${API_URL}/admin/auth/reset?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = (await r.json()) as { name?: string; email?: string; error?: string };
        if (!r.ok) {
          setLoadError(d.error ?? 'Invalid or expired reset link.');
          return;
        }
        setInfo({ name: d.name ?? '', email: d.email ?? '' });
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
      const res = await fetch(`${API_URL}/admin/auth/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Reset failed.');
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

  return (
    <AuthShell subtitle="Reset password">
      {loadError ? (
        <>
          <Banner tone="bad">{loadError}</Banner>
          <a href="/forgot-password" className="ui-auth-link">
            Request a new reset link
          </a>
        </>
      ) : !info ? (
        <p className="ui-sub">Verifying reset link…</p>
      ) : done ? (
        <Banner tone="good">Password updated. Redirecting you to sign in…</Banner>
      ) : (
        <form className="ui-auth-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="ui-auth-who">
            <strong>{info.name}</strong>
            <span className="ui-sub">{info.email}</span>
          </div>
          <FormField label="New password" hint="At least 12 characters">
            <TextBox
              ref={passwordRef}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
            />
          </FormField>
          <ConfirmPasswordSubmit
            label="Confirm new password"
            confirm={confirm}
            onConfirm={setConfirm}
            error={error}
            submitting={submitting}
            idleText="Set new password"
            busyText="Saving…"
          />
          <a href="/login" className="ui-auth-link">
            Back to sign in
          </a>
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthShell subtitle="Reset password">
          <p className="ui-sub">Loading…</p>
        </AuthShell>
      }
    >
      <ResetForm />
    </Suspense>
  );
}
