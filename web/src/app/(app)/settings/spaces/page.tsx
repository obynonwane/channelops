'use client';

import { useEffect, useState } from 'react';
import { spaces, emailDomains, type Space, type EmailDomain } from '../../../../lib/api';

function EmailSenderPanel({ space, onSaved }: { space: Space; onSaved: (updated: Space) => void }) {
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
    <div style={{ borderTop: '1px solid var(--surface-border, #E0DDD7)', padding: '12px 20px' }}>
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
                background: '#C84000',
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

const card: React.CSSProperties = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--surface-border, #E0DDD7)',
  borderRadius: 12,
  marginBottom: 12,
  overflow: 'hidden',
};

export default function SpacesSettingsPage() {
  const [list, setList] = useState<Space[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [archiving, setArchiving] = useState<string | null>(null);
  const [archiveConfirm, setArchiveConfirm] = useState<string | null>(null);

  useEffect(() => {
    spaces
      .list()
      .then((r) => setList(r.spaces))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleArchive(id: string) {
    setArchiving(id);
    try {
      const r = await spaces.archive(id);
      setList((prev) => prev.map((s) => (s.id === id ? r.space : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive space');
    } finally {
      setArchiving(null);
      setArchiveConfirm(null);
    }
  }

  async function handleOpenToJoin(id: string, openToJoin: boolean) {
    setError('');
    try {
      const r = await spaces.update(id, { openToJoin });
      setList((prev) => prev.map((s) => (s.id === id ? r.space : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change who can join this space');
    }
  }

  async function handleUnarchive(id: string) {
    setArchiving(id);
    try {
      const r = await spaces.unarchive(id);
      setList((prev) => prev.map((s) => (s.id === id ? r.space : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unarchive space');
    } finally {
      setArchiving(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const r = await spaces.create({ name, ...(description ? { description } : {}) });
      setList((prev) => [...prev, r.space]);
      setName('');
      setDescription('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create space');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: 640 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, marginBottom: 4 }}>Spaces</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Isolated operational contexts within your organisation.
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setError('');
          }}
          className="btn btn-primary"
          style={{ padding: '8px 16px', fontSize: 13 }}
        >
          {showForm ? 'Cancel' : '+ New Space'}
        </button>
      </div>

      {showForm && (
        <div style={{ ...card, padding: 20, marginBottom: 20 }}>
          <p
            style={{
              margin: '0 0 14px',
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--color-text-secondary)',
            }}
          >
            New space
          </p>
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>
                Space name <span style={{ color: 'var(--color-brand, #C84000)' }}>*</span>
              </label>
              <input
                type="text"
                required
                className="input"
                placeholder="e.g. Tech Operations"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>
                Description <span style={{ color: 'var(--color-text-secondary)' }}>(optional)</span>
              </label>
              <input
                type="text"
                className="input"
                placeholder="e.g. Partner update alerts and communications"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            {error && (
              <div
                style={{
                  padding: '10px 12px',
                  background: '#FEE2E2',
                  border: '1px solid #FECACA',
                  borderRadius: 6,
                  fontSize: 13,
                  color: '#DC2626',
                }}
              >
                {error}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="submit"
                disabled={saving}
                className="btn btn-primary"
                style={{ padding: '9px 18px', fontSize: 13 }}
              >
                {saving ? 'Creating…' : 'Create Space'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setError('');
                }}
                style={{
                  padding: '9px 14px',
                  fontSize: 13,
                  background: 'none',
                  border: '1px solid var(--surface-border, #E0DDD7)',
                  borderRadius: 8,
                  cursor: 'pointer',
                  color: 'var(--color-text-secondary)',
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div style={card}>
          {[1, 2].map((i) => (
            <div
              key={i}
              style={{ padding: 20, borderTop: i > 1 ? '1px solid var(--surface-border, #E0DDD7)' : undefined }}
            >
              <div className="skeleton" style={{ height: 16, width: '40%', borderRadius: 4, marginBottom: 8 }} />
              <div className="skeleton" style={{ height: 12, width: '60%', borderRadius: 4 }} />
            </div>
          ))}
        </div>
      ) : list.length === 0 ? (
        <div style={{ ...card, padding: 40, textAlign: 'center' }}>
          <p style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600 }}>No spaces yet</p>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Create your first space to organise your team's channels.
          </p>
        </div>
      ) : (
        list.map((space) => (
          <div key={space.id} style={card}>
            <div
              style={{
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{space.name}</p>
                  {space.approvalMode && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'var(--color-brand-light, #FEF0E7)',
                        color: 'var(--color-brand, #C84000)',
                      }}
                    >
                      Approval on
                    </span>
                  )}
                  {space.status === 'archived' && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'var(--surface-sub, #F0EEE9)',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      Archived
                    </span>
                  )}
                </div>
                {space.description && (
                  <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    {space.description}
                  </p>
                )}
                <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  Created{' '}
                  {new Date(space.createdAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
                {space.status !== 'archived' && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 10,
                      fontSize: 12,
                      color: 'var(--color-text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={space.openToJoin}
                      onChange={(e) => void handleOpenToJoin(space.id, e.target.checked)}
                    />
                    <span>
                      <strong style={{ color: 'var(--color-text)' }}>Open to join</strong> — any member of your
                      organisation can join as a read-only viewer
                    </span>
                  </label>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
                {space.status === 'archived' ? (
                  <button
                    onClick={() => handleUnarchive(space.id)}
                    disabled={archiving === space.id}
                    style={{
                      fontSize: 12,
                      padding: '5px 12px',
                      borderRadius: 7,
                      cursor: 'pointer',
                      border: '1px solid var(--surface-border, #E0DDD7)',
                      background: 'none',
                      color: 'var(--color-text-secondary)',
                      opacity: archiving === space.id ? 0.5 : 1,
                    }}
                  >
                    {archiving === space.id ? 'Working…' : 'Unarchive'}
                  </button>
                ) : archiveConfirm === space.id ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Archive this space?</span>
                    <button
                      onClick={() => handleArchive(space.id)}
                      disabled={archiving === space.id}
                      style={{
                        fontSize: 12,
                        padding: '4px 10px',
                        borderRadius: 6,
                        cursor: 'pointer',
                        border: '1px solid #DC2626',
                        background: '#DC2626',
                        color: '#fff',
                        opacity: archiving === space.id ? 0.5 : 1,
                      }}
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => setArchiveConfirm(null)}
                      style={{
                        fontSize: 12,
                        padding: '4px 10px',
                        borderRadius: 6,
                        cursor: 'pointer',
                        border: '1px solid var(--surface-border)',
                        background: 'none',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setArchiveConfirm(space.id)}
                    style={{
                      fontSize: 12,
                      padding: '5px 12px',
                      borderRadius: 7,
                      cursor: 'pointer',
                      border: '1px solid var(--surface-border, #E0DDD7)',
                      background: 'none',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    Archive
                  </button>
                )}
                <a
                  href={`/settings/spaces/${space.id}`}
                  style={{
                    fontSize: 13,
                    color: 'var(--color-brand, #C84000)',
                    textDecoration: 'none',
                    padding: '6px 14px',
                    borderRadius: 7,
                    border: '1px solid var(--color-brand, #C84000)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Manage →
                </a>
              </div>
            </div>
            <EmailSenderPanel
              space={space}
              onSaved={(updated) => setList((prev) => prev.map((s) => (s.id === space.id ? updated : s)))}
            />
          </div>
        ))
      )}
    </div>
  );
}
