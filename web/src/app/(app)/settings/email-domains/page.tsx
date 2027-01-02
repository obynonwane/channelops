'use client';

import { useEffect, useState } from 'react';
import { emailDomains as api, type EmailDomain, type DnsRecord } from '../../../../lib/api';
import { DomainChecks } from '../../../../components/DomainChecks';

const BRAND = 'var(--color-brand)';
const INPUT_STYLE = {
  padding: '8px 12px',
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  fontSize: 14,
  background: 'var(--color-surface-subtle)',
  color: 'var(--color-text)',
  width: '100%',
  boxSizing: 'border-box' as const,
};
const BTN = (primary = false): React.CSSProperties => ({
  padding: '7px 14px',
  fontSize: 13,
  fontWeight: 600,
  borderRadius: 6,
  border: primary ? 'none' : '1px solid var(--color-border)',
  background: primary ? BRAND : 'transparent',
  color: primary ? '#fff' : 'var(--color-text)',
  cursor: 'pointer',
  whiteSpace: 'nowrap' as const,
});

function StatusBadge({ status }: { status: string }) {
  const color = status === 'verified' ? '#16a34a' : status === 'pending' ? '#d97706' : '#6b7280';
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 600,
        padding: '2px 7px',
        borderRadius: 4,
        background: `${color}18`,
        color,
      }}
    >
      {status}
    </span>
  );
}

function DnsRecordsPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.dns>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [msg, setMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const d = await api.dns(id);
      setData(d);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to load DNS records');
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [id]);

  const verify = async () => {
    setVerifying(true);
    setMsg('');
    try {
      const d = await api.verify(id);
      setMsg(d.verified ? 'Domain verified!' : 'Not verified yet — DNS may still be propagating.');
      void load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Verification check failed');
    }
    setVerifying(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          borderRadius: 12,
          padding: 28,
          width: '100%',
          maxWidth: 640,
          maxHeight: '80vh',
          overflowY: 'auto',
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <p style={{ fontWeight: 700, fontSize: 16, margin: 0 }}>DNS records</p>
            {data && <StatusBadge status={data.status} />}
          </div>
          <button onClick={onClose} style={{ ...BTN(), padding: '4px 10px', fontSize: 13 }}>
            Close
          </button>
        </div>

        {loading && <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Loading…</p>}

        {!loading && data && (
          <>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
              Add these records to your DNS provider. Changes can take up to 48 hours to propagate.
            </p>
            {data.records.map((r, i) => (
              <div
                key={i}
                style={{
                  padding: '12px 16px',
                  marginBottom: 10,
                  borderRadius: 8,
                  background: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', minWidth: 60 }}>
                    TYPE
                  </span>
                  <span style={{ fontSize: 13, fontFamily: 'monospace' }}>{r.type}</span>
                </div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', minWidth: 60 }}>
                    NAME
                  </span>
                  <code
                    style={{ fontSize: 13, background: 'var(--color-surface)', padding: '2px 6px', borderRadius: 4 }}
                  >
                    {r.name}
                  </code>
                </div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', minWidth: 60 }}>
                    VALUE
                  </span>
                  <code
                    style={{
                      fontSize: 12,
                      background: 'var(--color-surface)',
                      padding: '2px 6px',
                      borderRadius: 4,
                      wordBreak: 'break-all',
                    }}
                  >
                    {r.value}
                  </code>
                </div>
                <span style={{ fontSize: 11, color: r.status === 'verified' ? '#16a34a' : '#d97706' }}>
                  {r.status === 'verified' ? '✓ Verified' : '⏳ Pending'}
                </span>
              </div>
            ))}

            <DomainChecks checks={data.checks} />

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
              <button onClick={verify} disabled={verifying} style={BTN(true)}>
                {verifying ? 'Checking…' : 'Check verification'}
              </button>
              {msg && (
                <span
                  style={{ fontSize: 13, color: msg.includes('verified!') ? '#16a34a' : 'var(--color-text-secondary)' }}
                >
                  {msg}
                </span>
              )}
            </div>
          </>
        )}

        {msg && !data && <p style={{ fontSize: 13, color: 'var(--color-error)' }}>{msg}</p>}
      </div>
    </div>
  );
}

function EditDomainPanel({
  domain,
  onClose,
  onSave,
}: {
  domain: EmailDomain;
  onClose: () => void;
  onSave: () => void;
}) {
  const [fromName, setFromName] = useState(domain.fromName);
  const [fromAddress, setFromAddress] = useState(domain.fromAddress);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      await api.update(domain.id, { fromName, fromAddress });
      onSave();
      onClose();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to save');
    }
    setSaving(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          borderRadius: 12,
          padding: 28,
          width: '100%',
          maxWidth: 480,
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
      >
        <p style={{ fontWeight: 700, fontSize: 16, margin: '0 0 20px' }}>Edit {domain.domain}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 6,
                color: 'var(--color-text-secondary)',
              }}
            >
              From name
            </label>
            <input
              style={INPUT_STYLE}
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="e.g. Acme Corp"
            />
            <p style={{ fontSize: 11, color: 'var(--color-text-disabled)', margin: '4px 0 0' }}>
              Displayed as the sender name in email clients.
            </p>
          </div>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 6,
                color: 'var(--color-text-secondary)',
              }}
            >
              From address prefix
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                style={{ ...INPUT_STYLE, flex: 1 }}
                value={fromAddress}
                onChange={(e) => setFromAddress(e.target.value)}
                placeholder="announcements"
              />
              <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
                @{domain.domain}
              </span>
            </div>
            <p style={{ fontSize: 11, color: 'var(--color-text-disabled)', margin: '4px 0 0' }}>
              Leave blank to use the default sender address.
            </p>
          </div>
        </div>
        {msg && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 12 }}>{msg}</p>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 24 }}>
          <button onClick={onClose} style={BTN()}>
            Cancel
          </button>
          <button onClick={save} disabled={saving} style={BTN(true)}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function EmailDomainsPage() {
  const [domains, setDomains] = useState<EmailDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newDomain, setNewDomain] = useState('');
  const [addError, setAddError] = useState('');
  const [dnsPanel, setDnsPanel] = useState<string | null>(null);
  const [editPanel, setEditPanel] = useState<EmailDomain | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = async () => {
    try {
      const d = await api.list();
      setDomains(d.domains);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : 'Could not load email domains.');
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const addDomain = async () => {
    const trimmed = newDomain.trim().toLowerCase();
    if (!trimmed) return;
    setAdding(true);
    setAddError('');
    try {
      await api.add({ domain: trimmed });
      setNewDomain('');
      await load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to add domain');
    }
    setAdding(false);
  };

  const makePrimary = async (id: string) => {
    try {
      await api.update(id, { isPrimary: true });
      await load();
    } catch (e) {
      setAddError(e instanceof Error ? e.message : 'Could not change the primary domain.');
    }
  };

  const remove = async (id: string) => {
    setRemoving(id);
    try {
      await api.remove(id);
      await load();
    } catch (e) {
      setAddError(e instanceof Error ? e.message : 'Could not remove the domain.');
    }
    setRemoving(null);
  };

  return (
    <div style={{ flex: 1, padding: '32px 40px', maxWidth: 780 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px', color: 'var(--color-text)' }}>Email domains</h1>
      <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: '0 0 32px' }}>
        Add your own sending domains so emails go out from your domain, not ours. After adding a domain, copy the DNS
        records into your DNS provider, then verify.
      </p>

      {/* Add domain form */}
      <div
        style={{
          padding: '20px 24px',
          borderRadius: 10,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          marginBottom: 28,
        }}
      >
        <p style={{ fontWeight: 600, fontSize: 14, margin: '0 0 12px' }}>Add a domain</p>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <input
              style={INPUT_STYLE}
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addDomain();
              }}
              placeholder="e.g. mail.yourcompany.com"
            />
            {addError && <p style={{ fontSize: 12, color: 'var(--color-error)', margin: '4px 0 0' }}>{addError}</p>}
          </div>
          <button onClick={addDomain} disabled={adding || !newDomain.trim()} style={BTN(true)}>
            {adding ? 'Adding…' : 'Add domain'}
          </button>
        </div>
        <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', margin: '8px 0 0' }}>
          Use a subdomain like <code>mail.yourcompany.com</code> to keep SPF records clean.
        </p>
      </div>

      {/* Domain list */}
      {loading && <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Loading…</p>}

      {!loading && domains.length === 0 && (
        <div
          style={{
            padding: '24px',
            borderRadius: 10,
            border: '1px dashed var(--color-border)',
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: 0 }}>
            No sending domains yet. Add one above to get started.
          </p>
        </div>
      )}

      {domains.map((d) => (
        <div
          key={d.id}
          style={{
            padding: '16px 20px',
            marginBottom: 12,
            borderRadius: 10,
            border: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{d.domain}</span>
              <StatusBadge status={d.status} />
              {d.isPrimary && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: 'rgba(var(--color-brand-rgb), 0.1)',
                    color: BRAND,
                  }}
                >
                  PRIMARY
                </span>
              )}
            </div>
            {(d.fromName || d.fromAddress) && (
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                From: {d.fromName || '—'}
                {d.fromAddress ? ` <${d.fromAddress}@${d.domain}>` : ''}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <button onClick={() => setDnsPanel(d.id)} style={BTN()}>
              DNS records
            </button>
            <button onClick={() => setEditPanel(d)} style={BTN()}>
              Edit
            </button>
            {!d.isPrimary && (
              <button onClick={() => void makePrimary(d.id)} style={BTN()}>
                Set primary
              </button>
            )}
            <button
              onClick={() => {
                if (confirm(`Remove ${d.domain}?`)) void remove(d.id);
              }}
              disabled={removing === d.id}
              style={{ ...BTN(), color: 'var(--color-error)', borderColor: 'var(--color-error)' }}
            >
              {removing === d.id ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </div>
      ))}

      <div
        style={{
          marginTop: 24,
          padding: '16px 20px',
          borderRadius: 8,
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
        }}
      >
        <p style={{ fontWeight: 600, fontSize: 13, margin: '0 0 4px' }}>How it works</p>
        <ol style={{ fontSize: 13, color: 'var(--color-text-secondary)', paddingLeft: 20, margin: 0, lineHeight: 1.8 }}>
          <li>
            Add your sending domain (use a subdomain like <code>mail.example.com</code>).
          </li>
          <li>Copy the DNS records into your domain registrar or DNS provider.</li>
          <li>Click "Check verification" once records have propagated (up to 48 h).</li>
          <li>Mark a verified domain as Primary — it becomes the default From address.</li>
        </ol>
      </div>

      {dnsPanel && <DnsRecordsPanel id={dnsPanel} onClose={() => setDnsPanel(null)} />}
      {editPanel && (
        <EditDomainPanel domain={editPanel} onClose={() => setEditPanel(null)} onSave={() => void load()} />
      )}
    </div>
  );
}
