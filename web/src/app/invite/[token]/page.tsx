'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { invites, type InviteDetails } from '../../../lib/api';
import { AuthPage, ErrorBanner, PasswordInput } from '../../../components/AuthShell';

const ROLE_LABELS: Record<string, string> = {
  space_admin: 'Admin',
  space_operator: 'Operator',
  space_drafter: 'Drafter',
  space_viewer: 'Viewer',
  org_admin: 'Org Admin',
};

export default function InvitePage() {
  const params = useParams();
  const router = useRouter();
  const token = typeof params.token === 'string' ? params.token : '';

  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [declining, setDeclining] = useState(false);
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    if (!token) return;
    invites
      .get(token)
      .then(setDetails)
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Invalid or expired invite'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleDecline() {
    setDeclining(true);
    try {
      const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
      await fetch(`${BASE}/api/invite/${token}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      setDeclined(true);
    } finally {
      setDeclining(false);
    }
  }

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');
    try {
      await invites.accept(token, { firstName, lastName, password });
      router.push('/sign-in?invited=1');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <AuthPage>
        <p style={{ fontSize: 13, color: '#6B6560' }}>Loading your invite…</p>
      </AuthPage>
    );
  }

  if (loadError) {
    return (
      <AuthPage>
        <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8, color: '#0F0E0C' }}>Invite not found</h1>
        <p style={{ fontSize: 14, color: '#6B6560', marginBottom: 20, lineHeight: 1.55 }}>{loadError}</p>
        <Link
          href="/sign-in"
          style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 600 }}
        >
          Sign in instead →
        </Link>
      </AuthPage>
    );
  }

  if (!details) return null;

  return (
    <AuthPage cardWidth={400}>
      <p style={{ fontSize: 13, color: '#6B6560', margin: '0 0 4px' }}>
        {details.inviter.name} has invited you to join
      </p>
      <h1 style={{ margin: '0 0 20px', fontSize: 22, fontWeight: 700, color: '#0F0E0C', letterSpacing: '-0.02em' }}>
        {details.org.name}
      </h1>

      {details.spaces.length > 0 && (
        <div
          style={{
            background: '#F7F6F3',
            border: '1px solid #E0DDD7',
            borderRadius: 8,
            padding: '12px 16px',
            marginBottom: 24,
          }}
        >
          <p
            style={{
              margin: '0 0 8px',
              fontSize: 11,
              fontWeight: 700,
              color: '#A09A93',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
            }}
          >
            Your access
          </p>
          {details.spaces.map((s) => (
            <div
              key={s.spaceId}
              style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}
            >
              <span style={{ fontWeight: 600, color: '#0F0E0C' }}>{s.name}</span>
              <span style={{ color: '#6B6560' }}>{ROLE_LABELS[s.role] ?? s.role}</span>
            </div>
          ))}
        </div>
      )}

      {/* Platform capability disclosure */}
      <div
        style={{
          background: '#F0FDF4',
          border: '1px solid #86EFAC',
          borderRadius: 8,
          padding: '12px 16px',
          marginBottom: 20,
          fontSize: 13,
          color: '#166534',
          lineHeight: 1.5,
        }}
      >
        <strong style={{ display: 'block', marginBottom: 4 }}>What you&apos;ll be able to do</strong>
        Send announcements to your team&apos;s partner channels and track delivery confirmations. Your account does not
        store or read private messages.
      </div>

      <form onSubmit={handleAccept} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <p style={{ margin: '0 0 2px', fontSize: 14, fontWeight: 600, color: '#0F0E0C' }}>Set up your account</p>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: '#6B6560' }}>
            Joining as <strong style={{ color: '#0F0E0C' }}>{details.invite.email}</strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F0E0C' }}>
              First name
            </label>
            <input
              type="text"
              required
              className="input"
              placeholder="Ada"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              autoComplete="given-name"
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F0E0C' }}>
              Last name
            </label>
            <input
              type="text"
              required
              className="input"
              placeholder="Lovelace"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              autoComplete="family-name"
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: '#0F0E0C' }}>
            Password
          </label>
          <PasswordInput
            value={password}
            onChange={setPassword}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            minLength={8}
          />
        </div>

        <ErrorBanner message={submitError} />

        <button
          type="submit"
          disabled={submitting}
          className="btn btn-primary"
          style={{ justifyContent: 'center', padding: '10px 14px' }}
        >
          {submitting ? 'Creating account…' : 'Accept invite →'}
        </button>
      </form>

      {declined ? (
        <div style={{ textAlign: 'center', padding: '8px 0 4px', borderTop: '1px solid #E0DDD7', marginTop: 4 }}>
          <p style={{ fontSize: 13, color: '#6B6560', margin: 0 }}>Invite declined. You can close this page.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 16 }}>
          <p style={{ textAlign: 'center', fontSize: 12, color: '#A09A93', margin: 0 }}>
            Already have an account?{' '}
            <Link href="/sign-in" style={{ color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 600 }}>
              Sign in
            </Link>
          </p>
          <button
            type="button"
            onClick={handleDecline}
            disabled={declining}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 12,
              color: '#A09A93',
              cursor: 'pointer',
              padding: 0,
              marginTop: 2,
            }}
          >
            {declining ? 'Declining…' : 'Decline this invite'}
          </button>
        </div>
      )}
    </AuthPage>
  );
}
