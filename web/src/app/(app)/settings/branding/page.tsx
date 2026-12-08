'use client';

import { useEffect, useState } from 'react';
import { auth, branding as api, type OrgBranding, type DnsRecord, type CnameDnsRecord } from '../../../../lib/api';

function TelegramBrandingSection({ plan }: { plan?: string | null }) {
  const growthPlans = ['growth', 'scale', 'enterprise'];
  const [displayName, setDisplayName] = useState('');
  const [aboutText, setAboutText] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!plan || !growthPlans.includes(plan)) return;
    fetch('/api/connectors/telegram/branding', { credentials: 'include' })
      .then((r) => r.json() as Promise<{ displayName?: string; aboutText?: string }>)
      .then((d) => {
        setDisplayName(d.displayName ?? '');
        setAboutText(d.aboutText ?? '');
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  if (!plan || !growthPlans.includes(plan))
    return (
      <div
        style={{
          marginTop: 24,
          padding: '20px 24px',
          borderRadius: 10,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
        }}
      >
        <p style={{ fontWeight: 600, fontSize: 14, margin: '0 0 4px' }}>
          Telegram bot display name{' '}
          <span
            style={{
              fontSize: 11,
              fontWeight: 500,
              color: '#C84000',
              background: 'rgba(200,64,0,0.08)',
              padding: '2px 7px',
              borderRadius: 4,
              marginLeft: 6,
            }}
          >
            Growth+
          </span>
        </p>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
          Customise the bot's display name and About text shown in Telegram groups.
        </p>
        <a href="/settings/billing" style={{ fontSize: 13, color: '#C84000', fontWeight: 600, textDecoration: 'none' }}>
          Upgrade to Growth →
        </a>
      </div>
    );

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      await fetch('/api/connectors/telegram/branding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ displayName, aboutText }),
      });
      setMsg('Saved');
    } catch {
      setMsg('Failed to save');
    }
    setSaving(false);
  };

  return (
    <div
      style={{
        marginTop: 24,
        padding: '20px 24px',
        borderRadius: 10,
        border: '1px solid var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      <p style={{ fontWeight: 600, fontSize: 14, margin: '0 0 4px' }}>Telegram bot display name</p>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 16px' }}>
        Shown as the bot name in Telegram groups. Growth+ feature.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          style={{
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            fontSize: 14,
            background: 'var(--color-surface-subtle)',
            color: 'var(--color-text)',
          }}
          placeholder="Display name (max 64 chars)"
          maxLength={64}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <input
          style={{
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            fontSize: 14,
            background: 'var(--color-surface-subtle)',
            color: 'var(--color-text)',
          }}
          placeholder="About text (max 120 chars)"
          maxLength={120}
          value={aboutText}
          onChange={(e) => setAboutText(e.target.value)}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            onClick={save}
            disabled={saving}
            style={{
              padding: '8px 18px',
              background: '#C84000',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontSize: 13,
              cursor: saving ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? 'Saving…' : 'Save bot name'}
          </button>
          {msg && (
            <span style={{ fontSize: 13, color: msg === 'Saved' ? 'var(--color-success)' : 'var(--color-error)' }}>
              {msg}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

const PLATFORM_ROWS = [
  { platform: 'Slack', current: 'ChannelOps app', upgraded: 'Display name in messages' },
  { platform: 'Telegram', current: '@ChannelOpsBot', upgraded: 'Display name prefixed in messages' },
  { platform: 'Discord', current: 'ChannelOps#0000', upgraded: 'Display name in messages' },
  { platform: 'Teams', current: 'ChannelOps connector', upgraded: 'Display name + logo in cards' },
  { platform: 'WhatsApp', current: 'Shared virtual number', upgraded: 'Dedicated number (Branded Add-on)' },
  { platform: 'Email', current: 'noreply@channelops.io', upgraded: 'noreply@yourdomain.com (custom domain)' },
];

const STATUS_COLOR: Record<string, string> = {
  verified: 'var(--color-success)',
  pending: 'var(--color-warning)',
  failed: 'var(--color-error)',
  not_started: '#94A3B8',
};

export default function BrandingPage() {
  const [values, setValues] = useState<OrgBranding>({
    displayName: null,
    logoUrl: null,
    emailFromName: null,
    emailDomain: null,
    emailDomainVerified: false,
    customDomain: null,
    plan: null,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);
  const canEditCustomDomain = orgRole === 'org_owner';

  // Email domain state
  const [domainInput, setDomainInput] = useState('');
  const [dnsRecords, setDnsRecords] = useState<DnsRecord[] | null>(null);
  const [domainStatus, setDomainStatus] = useState('');
  const [domainLoading, setDomainLoading] = useState(false);
  const [domainError, setDomainError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [removing, setRemoving] = useState(false);

  // Custom domain state
  const [customDomainVerified, setCustomDomainVerified] = useState(false);
  const [customDnsRecords, setCustomDnsRecords] = useState<CnameDnsRecord[] | null>(null);
  const [customDomainVerifying, setCustomDomainVerifying] = useState(false);
  const [customDomainRemoving, setCustomDomainRemoving] = useState(false);
  const [customDomainMsg, setCustomDomainMsg] = useState('');

  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => setOrgRole(null));
    api
      .get()
      .then((r) => {
        setValues(r.branding);
        if (r.branding.emailDomain) {
          api
            .getEmailDomainDns()
            .then((d) => {
              setDnsRecords(d.records);
              setDomainStatus(d.status);
            })
            .catch(() => {
              setDomainError('Failed to load DNS records. Try refreshing.');
            });
        }
        if (r.branding.customDomain) {
          api
            .getCustomDomain()
            .then((d) => {
              setCustomDomainVerified(d.verified);
              setCustomDnsRecords(d.dnsRecords);
            })
            .catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const r = await api.update({
        displayName: values.displayName || null,
        logoUrl: values.logoUrl || null,
        emailFromName: values.emailFromName || null,
        customDomain: values.customDomain || null,
      });
      setValues((prev) => ({ ...prev, ...r.branding }));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRegisterDomain() {
    const d = domainInput
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '');
    if (!d) return;
    setDomainLoading(true);
    setDomainError('');
    setDnsRecords(null);
    try {
      const r = await api.registerEmailDomain(d);
      setValues((prev) => ({ ...prev, emailDomain: d, emailDomainVerified: false }));
      setDnsRecords(r.domain.records);
      setDomainStatus(r.domain.status);
      setDomainInput('');
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'Failed to register domain.');
    } finally {
      setDomainLoading(false);
    }
  }

  async function handleVerify() {
    setVerifying(true);
    setDomainError('');
    try {
      const r = await api.verifyEmailDomain();
      setDomainStatus(r.status);
      setValues((prev) => ({ ...prev, emailDomainVerified: r.verified }));
      // Refresh DNS records to show updated statuses
      const dns = await api.getEmailDomainDns();
      setDnsRecords(dns.records);
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  }

  async function handleRemoveDomain() {
    if (!confirm('Remove this sending domain? Your emails will revert to the shared ChannelOps address.')) return;
    setRemoving(true);
    setDomainError('');
    try {
      await api.removeEmailDomain();
      setValues((prev) => ({ ...prev, emailDomain: null, emailDomainVerified: false }));
      setDnsRecords(null);
      setDomainStatus('');
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'Failed to remove domain.');
    } finally {
      setRemoving(false);
    }
  }

  // ── Styles ──────────────────────────────────────────────────────────────────

  const card: React.CSSProperties = {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 10,
    padding: '20px 24px',
    marginBottom: 16,
  };
  const field: React.CSSProperties = {
    width: '100%',
    padding: '9px 12px',
    borderRadius: 7,
    fontSize: 13,
    boxSizing: 'border-box',
    background: 'var(--color-surface-subtle)',
    border: '1px solid var(--color-border)',
    color: 'var(--color-text)',
    outline: 'none',
    fontFamily: 'inherit',
  };
  const label: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--color-text-secondary)',
    display: 'block',
    marginBottom: 6,
  };
  const sectionTitle: React.CSSProperties = {
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: 'var(--color-text-disabled)',
    marginBottom: 16,
  };
  const hint: React.CSSProperties = {
    fontSize: 12,
    color: 'var(--color-text-disabled)',
    marginTop: 5,
    lineHeight: 1.5,
  };
  const btn = (variant: 'primary' | 'secondary' | 'danger', disabled?: boolean): React.CSSProperties => ({
    padding: '8px 16px',
    borderRadius: 7,
    fontSize: 13,
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    border: 'none',
    background: variant === 'primary' ? '#C84000' : variant === 'danger' ? '#FEF2F2' : 'var(--color-surface-subtle)',
    color: variant === 'primary' ? '#fff' : variant === 'danger' ? 'var(--color-error)' : 'var(--color-text-secondary)',
  });

  if (loading) {
    return (
      <div style={{ maxWidth: 680 }}>
        {[1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ height: 120, borderRadius: 10, marginBottom: 16 }} />
        ))}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 680 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text)' }}>Branding</h1>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 28px' }}>
        Customise how your organisation appears to partners across every channel.
      </p>

      {/* Plan notice — only shown to orgs not yet on a branding-eligible plan */}
      {!['growth', 'scale', 'enterprise'].includes(values.plan ?? '') && (
        <div
          style={{
            background: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: 10,
            padding: '14px 18px',
            marginBottom: 24,
            display: 'flex',
            gap: 12,
            alignItems: 'flex-start',
          }}
        >
          <span style={{ fontSize: 16, flexShrink: 0 }}>⭐</span>
          <div>
            <p style={{ fontSize: 13, fontWeight: 600, color: '#92400E', margin: '0 0 4px' }}>Growth plan and above</p>
            <p style={{ fontSize: 12, color: '#B45309', margin: 0, lineHeight: 1.6 }}>
              Custom display name, logo, and email domain are available on Growth, Scale, and Enterprise. Messages
              currently show as sent from <strong>ChannelOps</strong> on shared infrastructure.{' '}
              <a href="/settings/billing" style={{ color: '#92400E' }}>
                Upgrade →
              </a>
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSave}>
        {/* Display name */}
        <div style={card}>
          <p style={sectionTitle}>Display name</p>
          <div style={{ marginBottom: 16 }}>
            <label style={label}>Organisation display name</label>
            <input
              type="text"
              value={values.displayName ?? ''}
              onChange={(e) => setValues((prev) => ({ ...prev, displayName: e.target.value || null }))}
              placeholder="Acme Corp"
              style={field}
            />
            <p style={hint}>Shown as the sender name on Slack, Telegram, Discord, Teams, Line, and Viber messages.</p>
          </div>
          <div>
            <label style={label}>Email From name</label>
            <input
              type="text"
              value={values.emailFromName ?? ''}
              onChange={(e) => setValues((prev) => ({ ...prev, emailFromName: e.target.value || null }))}
              placeholder="Acme Corp Alerts"
              style={field}
            />
            <p style={hint}>Overrides the connection-level From name for all email sends from this organisation.</p>
          </div>
        </div>

        {/* Logo */}
        <div style={card}>
          <p style={sectionTitle}>Logo URL</p>
          <input
            type="url"
            value={values.logoUrl ?? ''}
            onChange={(e) => setValues((prev) => ({ ...prev, logoUrl: e.target.value || null }))}
            placeholder="https://your-domain.com/logo.png"
            style={field}
          />
          <p style={hint}>Square PNG or JPG, 200×200 px or larger. Shown in Teams Adaptive Cards and Slack messages.</p>
          {values.logoUrl && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={values.logoUrl}
                alt="Logo preview"
                style={{
                  width: 48,
                  height: 48,
                  objectFit: 'contain',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                }}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Preview</span>
            </div>
          )}
        </div>

        {/* Custom domain (Enterprise) — only the Org Owner can change it */}
        <fieldset
          disabled={!canEditCustomDomain}
          style={{ border: 0, margin: 0, padding: 0, minWidth: 0, opacity: canEditCustomDomain ? 1 : 0.6 }}
        >
          <div style={card}>
            <p style={sectionTitle}>
              Custom domain <span style={{ color: '#4F46E5', fontWeight: 500, letterSpacing: 0 }}>Enterprise</span>
            </p>
            <p style={hint}>
              Route partner invite links, the partner portal, and confirmation links through your own domain (e.g.{' '}
              <code style={{ fontFamily: 'monospace' }}>comms.acmecorp.com</code>).
            </p>

            {/* Input + save row */}
            <div style={{ display: 'flex', gap: 10, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                value={values.customDomain ?? ''}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, customDomain: e.target.value || null }));
                  setCustomDnsRecords(null);
                  setCustomDomainVerified(false);
                  setCustomDomainMsg('');
                }}
                placeholder="comms.acmecorp.com"
                style={{ ...field, width: 280 }}
              />
              {values.customDomain && (
                <button
                  type="button"
                  onClick={async () => {
                    setCustomDomainMsg('');
                    // Save first via form submit is handled by the outer Save button;
                    // Fetch DNS instructions
                    try {
                      const d = await api.getCustomDomain();
                      setCustomDnsRecords(d.dnsRecords);
                      setCustomDomainVerified(d.verified);
                    } catch {
                      setCustomDomainMsg('Save branding first, then load DNS instructions.');
                    }
                  }}
                  style={btn('secondary')}
                >
                  Show DNS instructions
                </button>
              )}
            </div>

            {/* DNS records table */}
            {customDnsRecords && customDnsRecords.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 8 }}>
                  Step 1 — Add these records to your DNS provider:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {customDnsRecords.map((r, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        fontSize: 12,
                        fontFamily: 'monospace',
                        background: 'var(--color-surface-subtle)',
                        border: '1px solid var(--color-border)',
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 11,
                          color: 'var(--color-text-secondary)',
                          marginBottom: 4,
                          fontFamily: 'inherit',
                        }}
                      >
                        {r.type} · TTL {r.ttl}s — {r.purpose}
                      </div>
                      <div style={{ wordBreak: 'break-all', color: 'var(--color-text-secondary)' }}>
                        <span style={{ color: 'var(--color-text-disabled)' }}>Host: </span>
                        {r.host}
                      </div>
                      <div style={{ wordBreak: 'break-all', color: 'var(--color-text-secondary)', marginTop: 2 }}>
                        <span style={{ color: 'var(--color-text-disabled)' }}>Value: </span>
                        {r.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Verify button */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
                  <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', margin: 0 }}>
                    Step 2 — After adding the records:
                  </p>
                  <button
                    type="button"
                    disabled={customDomainVerifying || customDomainVerified}
                    onClick={async () => {
                      setCustomDomainVerifying(true);
                      setCustomDomainMsg('');
                      try {
                        const r = await api.verifyCustomDomain();
                        setCustomDomainVerified(r.verified);
                        setCustomDomainMsg(r.message);
                      } catch (e) {
                        setCustomDomainMsg(e instanceof Error ? e.message : 'Verification failed.');
                      } finally {
                        setCustomDomainVerifying(false);
                      }
                    }}
                    style={btn('primary', customDomainVerifying || customDomainVerified)}
                  >
                    {customDomainVerifying ? 'Checking…' : customDomainVerified ? '✓ Verified' : 'Verify domain'}
                  </button>
                  {!customDomainVerified && (
                    <button
                      type="button"
                      disabled={customDomainRemoving}
                      onClick={async () => {
                        if (!confirm('Remove this custom domain?')) return;
                        setCustomDomainRemoving(true);
                        try {
                          await api.removeCustomDomain();
                          setValues((prev) => ({ ...prev, customDomain: null }));
                          setCustomDnsRecords(null);
                          setCustomDomainVerified(false);
                          setCustomDomainMsg('');
                        } finally {
                          setCustomDomainRemoving(false);
                        }
                      }}
                      style={btn('danger', customDomainRemoving)}
                    >
                      {customDomainRemoving ? 'Removing…' : 'Remove'}
                    </button>
                  )}
                </div>

                {customDomainMsg && (
                  <p
                    style={{
                      fontSize: 13,
                      marginTop: 10,
                      color: customDomainVerified ? 'var(--color-success)' : 'var(--color-warning)',
                    }}
                  >
                    {customDomainMsg}
                  </p>
                )}
                <p style={{ ...hint, marginTop: 8 }}>
                  DNS changes can take up to 48 hours to propagate. Check back if verification fails initially.
                </p>
              </div>
            )}
          </div>
          {!canEditCustomDomain && orgRole !== undefined && (
            <p style={{ ...hint, marginTop: -8, marginBottom: 16 }}>Only the Org Owner can change the custom domain.</p>
          )}
        </fieldset>

        {saveError && <p style={{ fontSize: 13, color: 'var(--color-error)', marginBottom: 12 }}>{saveError}</p>}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <button type="submit" disabled={saving} style={btn('primary', saving)}>
            {saving ? 'Saving…' : 'Save branding'}
          </button>
          {saved && <span style={{ fontSize: 13, color: 'var(--color-success)' }}>Saved ✓</span>}
        </div>
      </form>

      {/* Email sending domain */}
      <div style={card}>
        <p style={sectionTitle}>
          Email sending domain{' '}
          <span style={{ color: 'var(--color-success)', fontWeight: 500, letterSpacing: 0 }}>Growth+</span>
        </p>

        {values.emailDomain ? (
          <div>
            {/* Current domain status */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                borderRadius: 8,
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                marginBottom: 16,
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    flexShrink: 0,
                    background: STATUS_COLOR[domainStatus] ?? '#94A3B8',
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{values.emailDomain}</span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: values.emailDomainVerified ? '#ECFDF5' : '#FFFBEB',
                    color: values.emailDomainVerified ? 'var(--color-success)' : 'var(--color-warning)',
                  }}
                >
                  {values.emailDomainVerified ? 'Verified' : 'Pending DNS'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={handleVerify} disabled={verifying} style={btn('secondary', verifying)}>
                  {verifying ? 'Checking…' : 'Check verification'}
                </button>
                <button type="button" onClick={handleRemoveDomain} disabled={removing} style={btn('danger', removing)}>
                  {removing ? 'Removing…' : 'Remove'}
                </button>
              </div>
            </div>

            {/* DNS records */}
            {dnsRecords && dnsRecords.length > 0 && (
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10 }}>
                  Add these DNS records to verify ownership:
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {dnsRecords.map((r, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        background: 'var(--color-surface-subtle)',
                        border: '1px solid var(--color-border)',
                        fontSize: 12,
                        fontFamily: 'monospace',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 4,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: 'inherit',
                            fontWeight: 700,
                            fontSize: 11,
                            color: STATUS_COLOR[r.status] ?? '#94A3B8',
                            textTransform: 'uppercase',
                          }}
                        >
                          {r.type} · {r.record} · {r.status}
                        </span>
                      </div>
                      <div style={{ color: 'var(--color-text-secondary)', wordBreak: 'break-all' }}>
                        <span style={{ color: 'var(--color-text-disabled)' }}>Name: </span>
                        {r.name}
                      </div>
                      <div style={{ color: 'var(--color-text-secondary)', wordBreak: 'break-all', marginTop: 2 }}>
                        <span style={{ color: 'var(--color-text-disabled)' }}>Value: </span>
                        {r.value}
                      </div>
                      {r.ttl && <div style={{ color: 'var(--color-text-disabled)', marginTop: 2 }}>TTL: {r.ttl}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {domainError && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 10 }}>{domainError}</p>}
          </div>
        ) : (
          <div>
            <p style={hint}>
              Add a custom sending domain so your emails arrive from{' '}
              <code style={{ fontFamily: 'monospace', fontSize: 12 }}>noreply@yourdomain.com</code> instead of{' '}
              <code style={{ fontFamily: 'monospace', fontSize: 12 }}>noreply@channelops.io</code>. You'll need to add
              DNS records to verify ownership.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 14, alignItems: 'center' }}>
              <input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="yourdomain.com"
                style={{ ...field, width: 260 }}
              />
              <button
                type="button"
                onClick={handleRegisterDomain}
                disabled={domainLoading || !domainInput.trim()}
                style={btn('primary', domainLoading || !domainInput.trim())}
              >
                {domainLoading ? 'Registering…' : 'Add domain'}
              </button>
            </div>
            {domainError && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{domainError}</p>}
          </div>
        )}
      </div>

      <TelegramBrandingSection plan={values.plan ?? null} />

      {/* What partners see */}
      <div style={card}>
        <p style={sectionTitle}>What partners see</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {PLATFORM_ROWS.map((row) => (
            <div key={row.platform} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13 }}>
              <span style={{ width: 76, fontWeight: 600, color: 'var(--color-text-secondary)', flexShrink: 0 }}>
                {row.platform}
              </span>
              <span style={{ flex: 1, color: 'var(--color-text-disabled)' }}>{row.current}</span>
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>→ Growth+: {row.upgraded}</span>
            </div>
          ))}
        </div>
        <div
          style={{
            marginTop: 16,
            padding: '12px 14px',
            borderRadius: 8,
            background: 'var(--color-surface-subtle)',
            border: '1px solid var(--color-border)',
          }}
        >
          <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.6 }}>
            <strong style={{ color: 'var(--color-text)' }}>Branded Reach Add-on</strong> (Scale · $49/mo): Dedicated
            WhatsApp number, dedicated SMS number, and custom Telegram bot username. Self-serve, activates within 24
            hours.
          </p>
        </div>
      </div>
    </div>
  );
}
