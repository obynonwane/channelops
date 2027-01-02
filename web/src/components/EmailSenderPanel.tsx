'use client';

import { useEffect, useState } from 'react';
import { spaces, emailDomains, type Space, type EmailDomain } from '../lib/api';

export function EmailSenderPanel({
  space,
  onSaved,
  plain = false,
}: {
  space: Space;
  onSaved: (updated: Space) => void;
  plain?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [domains, setDomains] = useState<EmailDomain[]>([]);
  const [domainId, setDomainId] = useState<string>(space.emailDomainId ?? '');
  const [fromAddr, setFromAddr] = useState(space.emailFromAddress);
  const [fromName, setFromName] = useState(space.emailFromName);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (open && domains.length === 0) {
      emailDomains
        .list()
        .then((d) => setDomains(d.domains))
        .catch(() => {});
    }
  }, [open, domains.length]);

  const selectedDomain = domains.find((d) => d.id === domainId);
  const preview =
    selectedDomain && fromAddr.trim()
      ? `${fromAddr.trim()}@${selectedDomain.domain}`
      : selectedDomain
        ? `noreply@${selectedDomain.domain}`
        : null;

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      const r = await spaces.patchEmailSender(space.id, {
        emailDomainId: domainId || null,
        emailFromAddress: fromAddr,
        emailFromName: fromName,
      });
      onSaved(r.space);
      setMsg('Saved');
      setTimeout(() => setOpen(false), 800);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to save');
    }
    setSaving(false);
  };

  const verifiedDomains = domains.filter((d) => d.status === 'verified');

  return (
    <div style={{ borderTop: plain ? 'none' : '1px solid var(--surface-border, #E0DDD7)', padding: '12px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)' }}>Email sender</span>
          {space.emailDomainId ? (
            <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--color-text-secondary)' }}>
              {space.emailFromAddress ? `${space.emailFromAddress}@…` : 'domain configured'}
            </span>
          ) : (
            <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--color-text-secondary)' }}>org default</span>
          )}
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 6,
            cursor: 'pointer',
            border: '1px solid var(--surface-border, #E0DDD7)',
            background: 'none',
            color: 'var(--color-text-secondary)',
          }}
        >
          {open ? 'Close' : 'Configure'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Sending domain</label>
            <select
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--surface-border, #E0DDD7)',
                fontSize: 13,
                background: 'var(--color-surface-subtle, #F7F6F3)',
                color: 'var(--color-text)',
              }}
            >
              <option value="">Use org default</option>
              {verifiedDomains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.domain}
                </option>
              ))}
            </select>
            {domains.length === 0 && (
              <p style={{ fontSize: 11, margin: '4px 0 0', color: 'var(--color-text-secondary)' }}>
                No verified domains yet. An Org Admin can add and verify one in Settings → Email domains.
              </p>
            )}
          </div>

          {domainId && (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  From address prefix
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    value={fromAddr}
                    onChange={(e) => setFromAddr(e.target.value)}
                    placeholder="e.g. sales"
                    style={{
                      flex: 1,
                      padding: '7px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--surface-border, #E0DDD7)',
                      fontSize: 13,
                      background: 'var(--color-surface-subtle, #F7F6F3)',
                      color: 'var(--color-text)',
                    }}
                  />
                  {selectedDomain && (
                    <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
                      @{selectedDomain.domain}
                    </span>
                  )}
                </div>
                {preview && (
                  <p style={{ fontSize: 11, margin: '4px 0 0', color: 'var(--color-text-secondary)' }}>
                    Preview: <code>{preview}</code>
                  </p>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>From name</label>
                <input
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="e.g. Acme Sales Team"
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--surface-border, #E0DDD7)',
                    fontSize: 13,
                    background: 'var(--color-surface-subtle, #F7F6F3)',
                    color: 'var(--color-text)',
                    boxSizing: 'border-box' as const,
                  }}
                />
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              onClick={save}
              disabled={saving}
              style={{
                padding: '7px 14px',
                fontSize: 13,
                fontWeight: 600,
                borderRadius: 6,
                border: 'none',
                background: 'var(--color-brand-ink)',
                color: '#fff',
                cursor: 'pointer',
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            {msg && (
              <span style={{ fontSize: 12, color: msg === 'Saved' ? '#16a34a' : 'var(--color-error)' }}>{msg}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
