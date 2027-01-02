'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { auth, security, twoFactor } from '../lib/api';
import { Section } from './SettingsSection';
import { Toggle } from './Toggle';

const muted = { fontSize: 13, color: 'var(--color-text-secondary)' } as const;

function OwnTwoFactor({ enabled, required }: { enabled: boolean; required: boolean }) {
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [off, setOff] = useState(false);

  async function turnOff(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await twoFactor.disable(password);
      setOff(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not turn off two-factor sign-in.');
    }
  }

  if (!enabled || off) {
    return (
      <p style={muted}>
        <Link href="/two-factor-setup" style={{ color: 'var(--color-brand, var(--color-brand))' }}>
          Set up two-factor sign-in
        </Link>{' '}
        for your own account.
      </p>
    );
  }
  return (
    <div>
      <p style={muted}>Two-factor sign-in is on for your account.</p>
      {required ? null : asking ? (
        <form onSubmit={turnOff} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input
            type="password"
            aria-label="Your password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ fontSize: 13, padding: '6px 10px' }}
          />
          <button type="submit" className="btn" style={{ fontSize: 13, padding: '6px 12px' }}>
            Turn off
          </button>
        </form>
      ) : (
        <button onClick={() => setAsking(true)} className="btn" style={{ fontSize: 13, padding: '6px 12px' }}>
          Turn off for my account
        </button>
      )}
      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}
    </div>
  );
}

export function TwoFactorSection() {
  const [required, setRequired] = useState(false);
  const [ownEnabled, setOwnEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([security.getMfaEnforcement(), auth.session().catch(() => ({ user: undefined }))])
      .then(([d, s]) => {
        setRequired(d.mfaRequired);
        setOwnEnabled(s.user?.twoFactorEnabled === true);
      })
      .catch(() => setError('Could not load these settings.'))
      .finally(() => setLoading(false));
  }, []);

  async function toggle(val: boolean) {
    setSaving(true);
    setError('');
    try {
      const result = await security.setMfaEnforcement(val);
      setRequired(result.mfaRequired);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      title="Two-factor sign-in"
      description="Members who sign in with email and password must set up two-factor before they can use Sako. Sign-ins through Google or your company's identity provider follow that provider's own rules."
    >
      {loading ? (
        <p style={muted}>Loading…</p>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <Toggle checked={required} onChange={toggle} disabled={saving} />
            <span style={{ fontSize: 13 }}>{required ? 'Required' : 'Optional'}</span>
          </div>
          <OwnTwoFactor enabled={ownEnabled} required={required} />
        </>
      )}
      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}
    </Section>
  );
}
