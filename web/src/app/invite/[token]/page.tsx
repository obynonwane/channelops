'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { invites, type InviteDetails } from '../../../lib/api';
import { AuthPage, ErrorBanner } from '../../../components/AuthShell';

const ROLE_LABELS: Record<string, string> = {
  space_admin:    'Admin',
  space_operator: 'Operator',
  space_drafter:  'Drafter',
  space_viewer:   'Viewer',
  org_admin:      'Org Admin',
};

export default function InvitePage() {
  const params = useParams();
  const router = useRouter();
  const token = typeof params.token === 'string' ? params.token : '';

  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!token) return;
    invites
      .get(token)
      .then(setDetails)
      .catch(err => setLoadError(err instanceof Error ? err.message : 'Invalid or expired invite'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');
    try {
      await invites.accept(token, { name, password });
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
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Loading invite…</p>
      </AuthPage>
    );
  }

  if (loadError) {
    return (
      <AuthPage>
        <h1 style={{ fontSize: 20, marginBottom: 8 }}>Invite not found</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 20 }}>{loadError}</p>
        <Link href="/sign-in" style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 500 }}>
          Sign in instead
        </Link>
      </AuthPage>
    );
  }

  if (!details) return null;

  return (
    <AuthPage cardWidth={400}>

      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 4px' }}>
        {details.inviter.name} invited you to join
      </p>
      <h1 style={{ margin: '0 0 20px', fontSize: 22 }}>{details.org.name}</h1>

      {details.spaces.length > 0 && (
        <div style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 8,
          padding: '12px 16px',
          marginBottom: 24,
        }}>
          <p style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Your access
          </p>
          {details.spaces.map(s => (
            <div key={s.spaceId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
              <span style={{ fontWeight: 500 }}>{s.name}</span>
              <span style={{ color: 'var(--color-text-secondary)' }}>{ROLE_LABELS[s.role] ?? s.role}</span>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleAccept} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <p style={{ margin: '0 0 2px', fontSize: 14, fontWeight: 600 }}>Create your account</p>
          <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--color-text-secondary)' }}>
            Joining as <strong>{details.invite.email}</strong>
          </p>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Your name</label>
          <input type="text" required className="input" placeholder="Ada Lovelace" value={name} onChange={e => setName(e.target.value)} autoComplete="name"/>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Password</label>
          <input type="password" required minLength={8} className="input" placeholder="At least 8 characters" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password"/>
        </div>

        <ErrorBanner message={submitError}/>

        <button type="submit" disabled={submitting} className="btn btn-primary" style={{ justifyContent: 'center', padding: '10px 14px' }}>
          {submitting ? 'Creating account…' : 'Accept invite'}
        </button>
      </form>

      <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 20 }}>
        Already have an account?{' '}
        <Link href="/sign-in" style={{ color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 500 }}>
          Sign in
        </Link>
      </p>
    </AuthPage>
  );
}
