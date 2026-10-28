'use client';

import { useEffect, useState } from 'react';
import { branding as api, type OrgBranding } from '../../../../lib/api';

const PLATFORM_ROWS = [
  { platform: 'Slack',    current: 'ChannelOps app',           upgraded: 'Display name shown in messages' },
  { platform: 'Telegram', current: '@ChannelOpsBot',            upgraded: 'Display name prefixed in messages' },
  { platform: 'Discord',  current: 'ChannelOps#0000',           upgraded: 'Display name shown in messages' },
  { platform: 'Teams',    current: 'ChannelOps connector',      upgraded: 'Display name + logo in cards' },
  { platform: 'WhatsApp', current: 'Shared virtual number',     upgraded: 'Dedicated number (Branded Add-on)' },
  { platform: 'Email',    current: 'via channelops.io',         upgraded: 'Custom From name (Growth+)' },
];

export default function BrandingPage() {
  const [values, setValues] = useState<OrgBranding>({ displayName: null, logoUrl: null, emailFromName: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [planError, setPlanError] = useState('');

  useEffect(() => {
    api.get()
      .then(r => setValues(r.branding))
      .catch(err => {
        if (err instanceof Error && err.message.includes('plan')) {
          setPlanError(err.message);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const r = await api.update({
        displayName: values.displayName || null,
        logoUrl: values.logoUrl || null,
        emailFromName: values.emailFromName || null,
      });
      setValues(r.branding);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  const field: React.CSSProperties = {
    width: '100%', padding: '9px 12px', borderRadius: 7, fontSize: 13, boxSizing: 'border-box',
    background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
    color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit',
  };

  const card: React.CSSProperties = {
    background: 'var(--color-surface)', border: '1px solid var(--color-border)',
    borderRadius: 10, padding: '20px 24px', marginBottom: 16,
  };

  const label: React.CSSProperties = {
    fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 6,
  };

  const sectionTitle: React.CSSProperties = {
    fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em',
    color: 'var(--color-text-disabled)', marginBottom: 16,
  };

  const hint: React.CSSProperties = {
    fontSize: 12, color: 'var(--color-text-disabled)', marginTop: 5,
  };

  if (loading) {
    return (
      <div style={{ padding: 32, maxWidth: 680 }}>
        <div className="skeleton" style={{ width: 120, height: 22, borderRadius: 5, marginBottom: 8 }} />
        <div className="skeleton" style={{ width: 280, height: 14, borderRadius: 5, marginBottom: 32 }} />
        {[1, 2, 3].map(i => (
          <div key={i} className="skeleton" style={{ height: 110, borderRadius: 10, marginBottom: 16 }} />
        ))}
      </div>
    );
  }

  return (
    <div style={{ padding: 32, maxWidth: 680 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text)' }}>
        Branding
      </h1>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 28px' }}>
        Customise how your organisation appears to partners across every channel.
      </p>

      {/* Plan notice */}
      <div style={{
        background: 'rgba(250,204,21,0.06)', border: '1px solid rgba(250,204,21,0.2)',
        borderRadius: 10, padding: '14px 18px', marginBottom: 24,
        display: 'flex', gap: 12, alignItems: 'flex-start',
      }}>
        <span style={{ fontSize: 16, flexShrink: 0 }}>⭐</span>
        <div>
          <p style={{ fontSize: 13, fontWeight: 600, color: '#FDE68A', margin: '0 0 4px' }}>
            Growth plan and above
          </p>
          <p style={{ fontSize: 12, color: '#CA8A04', margin: 0, lineHeight: 1.6 }}>
            Custom display name and logo are available on Growth, Scale, and Enterprise plans.
            Messages currently show as sent from <strong>ChannelOps</strong> on shared infrastructure.{' '}
            <a href="/settings/billing" style={{ color: '#FDE68A' }}>Upgrade →</a>
          </p>
        </div>
      </div>

      {planError && (
        <div style={{
          background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
          borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: '#F87171',
        }}>
          {planError}
        </div>
      )}

      <form onSubmit={handleSave}>
        {/* Display name card */}
        <div style={card}>
          <p style={sectionTitle}>Display name</p>

          <div style={{ marginBottom: 16 }}>
            <label style={label}>Organisation display name</label>
            <input
              type="text"
              value={values.displayName ?? ''}
              onChange={e => setValues(prev => ({ ...prev, displayName: e.target.value || null }))}
              placeholder="Acme Corp"
              style={field}
            />
            <p style={hint}>
              Shown as the sender name on Slack, Telegram, Discord, and Teams messages.
            </p>
          </div>

          <div>
            <label style={label}>Email From name</label>
            <input
              type="text"
              value={values.emailFromName ?? ''}
              onChange={e => setValues(prev => ({ ...prev, emailFromName: e.target.value || null }))}
              placeholder="Acme Corp Alerts"
              style={field}
            />
            <p style={hint}>
              Overrides the connection-level From name for all email sends from this organisation.
            </p>
          </div>
        </div>

        {/* Logo card */}
        <div style={card}>
          <p style={sectionTitle}>Logo URL</p>
          <input
            type="url"
            value={values.logoUrl ?? ''}
            onChange={e => setValues(prev => ({ ...prev, logoUrl: e.target.value || null }))}
            placeholder="https://your-domain.com/logo.png"
            style={field}
          />
          <p style={hint}>
            Square PNG or JPG, 200×200 px or larger. Shown in Teams Adaptive Cards and Slack messages.
          </p>
          {values.logoUrl && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={values.logoUrl}
                alt="Logo preview"
                style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--color-border)' }}
                onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
              />
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Preview</span>
            </div>
          )}
        </div>

        {/* What partners see */}
        <div style={card}>
          <p style={sectionTitle}>What partners see</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {PLATFORM_ROWS.map(row => (
              <div key={row.platform} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13 }}>
                <span style={{ width: 76, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0 }}>
                  {row.platform}
                </span>
                <span style={{ flex: 1, color: 'var(--color-text-disabled)' }}>{row.current}</span>
                <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>→ Growth+: {row.upgraded}</span>
              </div>
            ))}
          </div>
          <div style={{
            marginTop: 16, padding: '12px 14px', borderRadius: 8,
            background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
          }}>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.6 }}>
              <strong style={{ color: 'var(--color-text)' }}>Branded Reach Add-on</strong> (Scale · $49/mo):
              {' '}Dedicated WhatsApp number, dedicated SMS number, and custom Telegram bot username.
              Self-serve, activates within 24 hours.
            </p>
          </div>
        </div>

        {error && (
          <p style={{ fontSize: 13, color: '#F87171', marginBottom: 12 }}>{error}</p>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: '9px 20px', borderRadius: 8, fontSize: 13, fontWeight: 600,
              background: '#C84000', border: 'none', color: '#fff',
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? 'Saving…' : 'Save branding'}
          </button>
          {saved && (
            <span style={{ fontSize: 13, color: '#4ADE80' }}>Saved ✓</span>
          )}
        </div>
      </form>
    </div>
  );
}
