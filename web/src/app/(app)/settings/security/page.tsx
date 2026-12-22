'use client';

import { useState, useEffect } from 'react';
import { security, type SsoConfig, type ScimToken } from '../../../../lib/api';
import { SsoConnectionPanel } from '../../../../components/SsoConnectionPanel';

// ─── Section wrapper ─────────────────────────────────────────────────────────

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: 32, marginBottom: 32 }}>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{title}</h2>
        {description && (
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>{description}</p>
        )}
      </div>
      {children}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      style={{
        width: 40,
        height: 22,
        borderRadius: 11,
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        background: checked ? 'var(--color-brand, #C84000)' : 'var(--color-border, #E0DDD7)',
        position: 'relative',
        transition: 'background 150ms',
        flexShrink: 0,
      }}
      aria-checked={checked}
      role="switch"
    >
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: checked ? 21 : 3,
          width: 16,
          height: 16,
          borderRadius: '50%',
          background: '#fff',
          transition: 'left 150ms',
        }}
      />
    </button>
  );
}

function StatusBadge({ ok }: { ok: boolean }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 12,
        fontWeight: 500,
        padding: '2px 8px',
        borderRadius: 4,
        background: ok ? '#DCFCE7' : 'var(--color-surface)',
        color: ok ? '#166534' : 'var(--color-text-secondary)',
        border: `1px solid ${ok ? '#BBF7D0' : 'var(--color-border)'}`,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: ok ? '#16A34A' : '#D1D5DB',
          display: 'inline-block',
        }}
      />
      {ok ? 'Configured' : 'Not configured'}
    </span>
  );
}

// ─── MFA Enforcement ─────────────────────────────────────────────────────────

function MfaSection() {
  const [mfaRequired, setMfaRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    security
      .getMfaEnforcement()
      .then((d) => setMfaRequired(d.mfaRequired))
      .catch(() => setError('Failed to load MFA settings'))
      .finally(() => setLoading(false));
  }, []);

  async function toggle(val: boolean) {
    setSaving(true);
    setError('');
    try {
      const result = await security.setMfaEnforcement(val);
      setMfaRequired(result.mfaRequired);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      title="Two-factor authentication"
      description="Require all workspace members to enable two-factor authentication when signing in with email and password."
    >
      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Loading…</p>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Toggle checked={mfaRequired} onChange={toggle} disabled={saving} />
          <span style={{ fontSize: 13 }}>{mfaRequired ? 'MFA is required for all members' : 'MFA is optional'}</span>
        </div>
      )}
      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}
    </Section>
  );
}

// ─── Backup Codes ────────────────────────────────────────────────────────────

function BackupCodesSection() {
  const [codes, setCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setLoading(true);
    setError('');
    try {
      const result = await security.generateBackupCodes();
      setCodes(result.codes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enable two-factor authentication first');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Section
      title="Backup codes"
      description="Generate one-time backup codes to use if you lose access to your authenticator app."
    >
      {codes.length > 0 ? (
        <div>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
            Save these codes somewhere safe. Each code can only be used once.
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: 6,
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 6,
              padding: 16,
              marginBottom: 12,
            }}
          >
            {codes.map((code) => (
              <code key={code} style={{ fontSize: 13, fontFamily: 'monospace', letterSpacing: '0.05em' }}>
                {code}
              </code>
            ))}
          </div>
          <button
            onClick={() => navigator.clipboard.writeText(codes.join('\n'))}
            className="btn"
            style={{ fontSize: 13, padding: '6px 12px' }}
          >
            Copy all
          </button>
        </div>
      ) : (
        <button onClick={generate} disabled={loading} className="btn" style={{ fontSize: 13, padding: '8px 14px' }}>
          {loading ? 'Generating…' : 'Generate backup codes'}
        </button>
      )}
      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}
    </Section>
  );
}

// ─── SAML SSO ────────────────────────────────────────────────────────────────

function SsoSection() {
  const [config, setConfig] = useState<SsoConfig | null>(null);
  const [serviceProvider, setServiceProvider] = useState<{ replyUrl: string; identifier: string } | null>(null);
  const [ssoOnly, setSsoOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [metadataUrl, setMetadataUrl] = useState('');
  const [metadataXml, setMetadataXml] = useState('');
  const [emailDomain, setEmailDomain] = useState('');
  const [spMetadata, setSpMetadata] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState('');

  useEffect(() => {
    Promise.all([security.getSso(), security.getMfaEnforcement()])
      .then(([ssoData, mfaData]) => {
        setConfig(ssoData.config);
        setServiceProvider(ssoData.serviceProvider);
        setSsoOnly(mfaData.ssoOnly);
      })
      .catch(() => setError('Failed to load SSO settings'))
      .finally(() => setLoading(false));
  }, []);

  async function verifyDomain() {
    setVerifying(true);
    setVerifyMessage('');
    try {
      const r = await security.verifySsoDomain();
      setVerifyMessage(r.message);
      if (r.verified) setConfig((c) => (c ? { ...c, emailDomainVerified: true } : c));
    } catch (err) {
      setVerifyMessage(err instanceof Error ? err.message : 'Could not check the DNS record');
    } finally {
      setVerifying(false);
    }
  }

  async function loadSpMetadata() {
    const xml = await security.getSpMetadata();
    setSpMetadata(xml);
  }

  async function save() {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const body: Parameters<typeof security.saveSso>[0] = {};
      if (metadataUrl) body.idpMetadataUrl = metadataUrl;
      if (metadataXml) body.idpMetadataXml = metadataXml;
      if (emailDomain) body.emailDomain = emailDomain.toLowerCase().replace(/^@/, '');
      const saved = await security.saveSso(body);
      const updated = await security.getSso();
      setConfig(updated.config);
      setShowForm(false);
      setMetadataUrl('');
      setMetadataXml('');
      setEmailDomain('');
      if (saved.ssoOnlyTurnedOff) setSsoOnly(false);
      setSuccess(
        saved.ssoOnlyTurnedOff
          ? 'Saved. SSO only was turned off because the settings changed. Run Test connection, then turn it on again.'
          : 'SAML SSO configuration saved.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save SSO config');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm('Remove SAML SSO configuration? SSO-only mode will also be disabled.')) return;
    setDeleting(true);
    setError('');
    try {
      await security.deleteSso();
      setConfig(null);
      setSsoOnly(false);
      setSuccess('SSO configuration removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove SSO config');
    } finally {
      setDeleting(false);
    }
  }

  async function toggleSsoOnly(val: boolean) {
    setError('');
    try {
      const result = await security.setSsoOnly(val);
      setSsoOnly(result.ssoOnly);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update SSO-only setting');
    }
  }

  return (
    <Section title="SAML SSO" description="Allow members to sign in via your identity provider (Okta, Azure AD, etc.).">
      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Loading…</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <StatusBadge ok={!!config} />
            {config && (
              <>
                <button
                  onClick={() => {
                    setShowForm(true);
                    setSuccess('');
                  }}
                  className="btn"
                  style={{ fontSize: 12, padding: '4px 10px' }}
                >
                  Edit
                </button>
                <button
                  onClick={remove}
                  disabled={deleting}
                  className="btn"
                  style={{ fontSize: 12, padding: '4px 10px', color: 'var(--color-error)' }}
                >
                  {deleting ? 'Removing…' : 'Remove'}
                </button>
              </>
            )}
            {!config && !showForm && (
              <button
                onClick={() => setShowForm(true)}
                className="btn btn-primary"
                style={{ fontSize: 13, padding: '7px 14px' }}
              >
                Configure SAML
              </button>
            )}
          </div>

          {config && (
            <div
              style={{
                fontSize: 13,
                color: 'var(--color-text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {config.idpEntityId && (
                <span>
                  IdP Entity ID: <code style={{ fontSize: 12 }}>{config.idpEntityId}</code>
                </span>
              )}
              {config.idpSsoUrl && (
                <span>
                  SSO URL: <code style={{ fontSize: 12 }}>{config.idpSsoUrl}</code>
                </span>
              )}
              {config.emailDomain ? (
                <span>
                  Email domain: <code style={{ fontSize: 12 }}>{config.emailDomain}</code>{' '}
                  {config.emailDomainVerified ? (
                    <span style={{ color: '#15803D', fontWeight: 600 }}>✓ Verified</span>
                  ) : (
                    <span style={{ color: '#B45309', fontWeight: 600 }}>Not verified yet</span>
                  )}
                </span>
              ) : (
                <span style={{ color: '#B45309' }}>
                  No email domain set — users cannot discover SSO from the sign-in page.
                </span>
              )}
              {config.emailDomain && !config.emailDomainVerified && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid #FDE68A',
                    background: 'rgba(253, 230, 138, 0.15)',
                  }}
                >
                  <p style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 600 }}>
                    Prove you own {config.emailDomain} to turn on SSO sign-in for it
                  </p>
                  <p style={{ margin: '0 0 6px', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    Add this TXT record at your DNS provider, then check it. DNS changes can take a while to appear.
                  </p>
                  <p style={{ margin: '0 0 8px', fontSize: 12 }}>
                    Host: <code>{config.domainVerification?.host}</code>
                    <br />
                    Value: <code>{config.domainVerification?.value}</code>
                  </p>
                  <button
                    onClick={() => void verifyDomain()}
                    disabled={verifying}
                    style={{
                      padding: '5px 12px',
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: '1px solid var(--color-border)',
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    {verifying ? 'Checking…' : 'Check DNS record'}
                  </button>
                  {verifyMessage && <span style={{ marginLeft: 10, fontSize: 12 }}>{verifyMessage}</span>}
                </div>
              )}
            </div>
          )}

          <SsoConnectionPanel serviceProvider={serviceProvider} config={config} />

          {showForm && (
            <div
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
                  IdP Metadata URL
                </label>
                <input
                  type="url"
                  value={metadataUrl}
                  onChange={(e) => setMetadataUrl(e.target.value)}
                  className="input"
                  placeholder="https://your-idp.example.com/metadata"
                  style={{ fontSize: 13 }}
                />
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                  Paste the metadata URL from your IdP. We'll fetch it automatically.
                </p>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
                  Or paste IdP Metadata XML
                </label>
                <textarea
                  value={metadataXml}
                  onChange={(e) => setMetadataXml(e.target.value)}
                  rows={4}
                  className="input"
                  placeholder='<?xml version="1.0"?>...'
                  style={{ fontSize: 12, fontFamily: 'monospace', resize: 'vertical' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
                  Email domain{' '}
                  <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>(for SSO discovery)</span>
                </label>
                <input
                  type="text"
                  value={emailDomain}
                  onChange={(e) => setEmailDomain(e.target.value)}
                  className="input"
                  placeholder="company.com"
                  style={{ fontSize: 13 }}
                />
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                  Users with this email domain will be redirected to your IdP when they click "Sign in with SSO".
                </p>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={save}
                  disabled={saving || (!metadataUrl && !metadataXml)}
                  className="btn btn-primary"
                  style={{ fontSize: 13, padding: '8px 14px' }}
                >
                  {saving ? 'Saving…' : 'Save configuration'}
                </button>
                <button
                  onClick={() => {
                    setShowForm(false);
                    setMetadataUrl('');
                    setMetadataXml('');
                  }}
                  className="btn"
                  style={{ fontSize: 13, padding: '8px 14px' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {config && (
            <div>
              <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Service Provider metadata</p>
              {spMetadata ? (
                <div style={{ position: 'relative' }}>
                  <textarea
                    readOnly
                    value={spMetadata}
                    rows={5}
                    className="input"
                    style={{ fontSize: 11, fontFamily: 'monospace', resize: 'vertical' }}
                  />
                  <button
                    onClick={() => navigator.clipboard.writeText(spMetadata)}
                    className="btn"
                    style={{ fontSize: 11, padding: '3px 8px', marginTop: 4 }}
                  >
                    Copy
                  </button>
                </div>
              ) : (
                <button onClick={loadSpMetadata} className="btn" style={{ fontSize: 12, padding: '5px 10px' }}>
                  Show SP metadata XML
                </button>
              )}
            </div>
          )}

          {config && (
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--color-border)' }}>
              <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>SSO-only mode</p>
              <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 10 }}>
                Turn off email and password sign-in. Everyone must then sign in through your identity provider.
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Toggle checked={ssoOnly} onChange={toggleSsoOnly} disabled={!ssoOnly && !config.testedAt} />
                <span style={{ fontSize: 13 }}>
                  {ssoOnly ? 'SSO-only is enabled' : 'Email/password sign-in is allowed'}
                </span>
              </div>
              {!ssoOnly && !config.testedAt && (
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                  Turn on only after a test sign-in has passed, so you cannot lock everyone out. Run Test connection
                  above first.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}
      {success && <p style={{ fontSize: 13, color: '#166534', marginTop: 8 }}>{success}</p>}
    </Section>
  );
}

// ─── SCIM Provisioning ───────────────────────────────────────────────────────

function ScimSection() {
  const [tokens, setTokens] = useState<ScimToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newToken, setNewToken] = useState('');
  const [error, setError] = useState('');

  const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
  const scimBase = `${BASE}/scim/v2`;

  useEffect(() => {
    security
      .listScimTokens()
      .then((d) => setTokens(d.tokens))
      .catch(() => setError('Failed to load SCIM tokens'))
      .finally(() => setLoading(false));
  }, []);

  async function create() {
    if (!newName.trim()) return;
    setCreating(true);
    setError('');
    try {
      const result = await security.createScimToken(newName.trim());
      setTokens((prev) => [...prev, result.token]);
      setNewToken(result.token.rawToken);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create token');
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm('Revoke this SCIM token? Any IdP using it will immediately lose access.')) return;
    try {
      await security.deleteScimToken(id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
      if (newToken) setNewToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke token');
    }
  }

  return (
    <Section
      title="SCIM provisioning"
      description="Automatically provision and deprovision users from your identity provider."
    >
      <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
        SCIM endpoint:{' '}
        <code style={{ fontSize: 12, background: 'var(--color-surface)', padding: '1px 5px', borderRadius: 3 }}>
          {scimBase}/Users
        </code>
      </div>

      {newToken && (
        <div
          style={{
            background: '#FEF9C3',
            border: '1px solid #FDE047',
            borderRadius: 6,
            padding: 12,
            marginBottom: 12,
            fontSize: 13,
          }}
        >
          <p style={{ fontWeight: 500, margin: '0 0 6px' }}>Token created — copy it now. It won't be shown again.</p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <code style={{ fontSize: 12, wordBreak: 'break-all', flex: 1 }}>{newToken}</code>
            <button
              onClick={() => navigator.clipboard.writeText(newToken)}
              className="btn"
              style={{ fontSize: 11, padding: '3px 8px', flexShrink: 0 }}
            >
              Copy
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Loading…</p>
      ) : (
        <>
          {tokens.length > 0 && (
            <div
              style={{ border: '1px solid var(--color-border)', borderRadius: 6, overflow: 'hidden', marginBottom: 12 }}
            >
              {tokens.map((t, i) => (
                <div
                  key={t.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    fontSize: 13,
                    borderTop: i > 0 ? '1px solid var(--color-border)' : undefined,
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 500 }}>{t.name}</span>
                    <span style={{ color: 'var(--color-text-secondary)', marginLeft: 10 }}>
                      Created {new Date(t.createdAt).toLocaleDateString()}
                      {t.lastUsedAt && ` · Last used ${new Date(t.lastUsedAt).toLocaleDateString()}`}
                    </span>
                  </div>
                  <button
                    onClick={() => revoke(t.id)}
                    className="btn"
                    style={{ fontSize: 12, padding: '4px 10px', color: 'var(--color-error)' }}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && create()}
              className="input"
              placeholder="Token name (e.g. Okta)"
              style={{ fontSize: 13, flex: 1 }}
            />
            <button
              onClick={create}
              disabled={creating || !newName.trim()}
              className="btn btn-primary"
              style={{ fontSize: 13, padding: '8px 14px', flexShrink: 0 }}
            >
              {creating ? 'Creating…' : 'Create token'}
            </button>
          </div>
        </>
      )}

      {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}
    </Section>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function SecurityPage() {
  return (
    <div style={{ maxWidth: 600 }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Security</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
          Manage authentication, SSO, and user provisioning for your workspace.
        </p>
      </div>

      <MfaSection />
      <BackupCodesSection />
      <SsoSection />
      <ScimSection />
    </div>
  );
}
