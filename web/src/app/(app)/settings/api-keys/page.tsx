'use client';

import { useState } from 'react';
import ShowMore from '../../../../components/ShowMore';
import { listQueryString } from '../../../../lib/api';
import { usePagedList } from '../../../../lib/use-paged-list';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type ApiKey = {
  id: string;
  name: string;
  scopes: string[];
  keyPreview: string;
  lastUsedAt: string | null;
  createdAt: string;
};

const AVAILABLE_SCOPES = [
  { value: 'read:announcements', label: 'Read announcements' },
  { value: 'write:announcements', label: 'Write announcements' },
  { value: 'read:channels', label: 'Read channels' },
  { value: 'read:reminders', label: 'Read reminders' },
  { value: 'write:reminders', label: 'Write reminders' },
];

const card: React.CSSProperties = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--surface-border, #E0DDD7)',
  borderRadius: 12,
  marginBottom: 16,
  overflow: 'hidden',
};

function ScopeBadge({ scope }: { scope: string }) {
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 7px',
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: 'var(--surface-sub, #F0EEE9)',
        color: 'var(--color-text-secondary)',
        marginRight: 4,
        marginBottom: 2,
      }}
    >
      {scope}
    </span>
  );
}

const noKeysYet = (count: number, failed: boolean) => count === 0 && !failed;

export default function ApiKeysPage() {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState('');
  const [copied, setCopied] = useState(false);
  const [revokeConfirm, setRevokeConfirm] = useState<string | null>(null);

  const list = usePagedList<ApiKey>(async (cursor) => {
    const res = await fetch(`${BASE}/api/api-keys${listQueryString({ cursor })}`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed');
    const d = (await res.json()) as { keys: ApiKey[]; nextCursor: string | null; total?: number };
    return { items: d.keys, nextCursor: d.nextCursor, total: d.total };
  }, 'keys');
  const { rows: keys, loading } = list;

  function toggleScope(scope: string) {
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (selectedScopes.length === 0) {
      setFormError('Select at least one scope.');
      return;
    }
    setCreating(true);
    setFormError('');
    try {
      const res = await fetch(`${BASE}/api/api-keys`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, scopes: selectedScopes }),
      });
      const data = (await res.json()) as {
        key?: string;
        id?: string;
        name?: string;
        scopes?: string[];
        keyPreview?: string;
        createdAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? 'Failed');
      setNewKey(data.key ?? null);
      setNewKeyName(data.name ?? '');
      void list.refresh();
      setShowForm(false);
      setName('');
      setSelectedScopes([]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create key');
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    await fetch(`${BASE}/api/api-keys/${id}`, { method: 'DELETE', credentials: 'include' }).catch(() => {});
    list.removeWhere((k) => k.id === id);
    setRevokeConfirm(null);
  }

  async function handleCopy() {
    if (!newKey) return;
    await navigator.clipboard.writeText(newKey).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div style={{ maxWidth: 680 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, marginBottom: 4 }}>API Keys</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Programmatic access to ChannelOps. Keys are shown only once on creation.
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setFormError('');
          }}
          className="btn btn-primary"
          style={{ padding: '8px 16px', fontSize: 13 }}
        >
          {showForm ? 'Cancel' : '+ Create API key'}
        </button>
      </div>

      {/* New key revealed */}
      {newKey && (
        <div
          style={{
            ...card,
            border: '1px solid rgba(34,197,94,0.4)',
            background: 'rgba(34,197,94,0.06)',
            padding: 18,
            marginBottom: 20,
          }}
        >
          <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: '#15803D' }}>
            {`Key “${newKeyName}” created — copy it now. It will not be shown again.`}
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <code
              style={{
                flex: 1,
                padding: '8px 12px',
                background: 'rgba(0,0,0,0.08)',
                borderRadius: 6,
                fontSize: 12,
                fontFamily: 'monospace',
                wordBreak: 'break-all',
                color: 'var(--color-text)',
              }}
            >
              {newKey}
            </code>
            <button onClick={handleCopy} className="btn" style={{ padding: '8px 14px', fontSize: 12, flexShrink: 0 }}>
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button
              onClick={() => setNewKey(null)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-text-secondary)',
                fontSize: 18,
                padding: '0 4px',
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Create form */}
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
            New API key
          </p>
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Key name</label>
              <input
                required
                className="input"
                placeholder="e.g. CI pipeline, Zapier integration"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 500 }}>Scopes</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {AVAILABLE_SCOPES.map((s) => (
                  <label
                    key={s.value}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedScopes.includes(s.value)}
                      onChange={() => toggleScope(s.value)}
                    />
                    <span>{s.label}</span>
                    <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontFamily: 'monospace' }}>
                      {s.value}
                    </span>
                  </label>
                ))}
              </div>
            </div>
            {formError && (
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
                {formError}
              </div>
            )}
            <button
              type="submit"
              disabled={creating}
              className="btn btn-primary"
              style={{ alignSelf: 'flex-start', padding: '9px 18px', fontSize: 13 }}
            >
              {creating ? 'Creating…' : 'Create key'}
            </button>
          </form>
        </div>
      )}

      {/* Keys list */}
      <div style={card}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
          <p
            style={{
              margin: 0,
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--color-text-secondary)',
            }}
          >
            Active keys
          </p>
        </div>
        {loading ? (
          <div style={{ padding: 18 }}>
            {[1, 2].map((i) => (
              <div key={i} className="skeleton" style={{ height: 20, marginBottom: 10, borderRadius: 4 }} />
            ))}
          </div>
        ) : noKeysYet(keys.length, list.failed) ? (
          <p
            style={{
              padding: '28px 18px',
              fontSize: 13,
              color: 'var(--color-text-secondary)',
              margin: 0,
              textAlign: 'center',
            }}
          >
            No API keys yet. Create your first key to access ChannelOps programmatically.
          </p>
        ) : (
          keys.map((k, i) => (
            <div
              key={k.id}
              style={{
                padding: '14px 18px',
                borderTop: i > 0 ? '1px solid var(--surface-border, #E0DDD7)' : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{k.name}</p>
                    <code style={{ fontSize: 11, color: 'var(--color-text-secondary)', fontFamily: 'monospace' }}>
                      {k.keyPreview}
                    </code>
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    {k.scopes.map((s) => (
                      <ScopeBadge key={s} scope={s} />
                    ))}
                  </div>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--color-text-secondary)' }}>
                    Created {new Date(k.createdAt).toLocaleDateString()}
                    {k.lastUsedAt ? ` · Last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : ' · Never used'}
                  </p>
                </div>
                <div>
                  {revokeConfirm === k.id ? (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Revoke?</span>
                      <button
                        onClick={() => handleRevoke(k.id)}
                        style={{
                          fontSize: 12,
                          background: 'none',
                          border: '1px solid #FECACA',
                          borderRadius: 6,
                          padding: '4px 10px',
                          cursor: 'pointer',
                          color: '#DC2626',
                        }}
                      >
                        Yes, revoke
                      </button>
                      <button
                        onClick={() => setRevokeConfirm(null)}
                        style={{
                          fontSize: 12,
                          background: 'none',
                          border: '1px solid var(--surface-border, #E0DDD7)',
                          borderRadius: 6,
                          padding: '4px 10px',
                          cursor: 'pointer',
                          color: 'var(--color-text-secondary)',
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setRevokeConfirm(k.id)}
                      style={{
                        fontSize: 12,
                        background: 'none',
                        border: '1px solid rgba(248,113,113,0.3)',
                        borderRadius: 6,
                        padding: '5px 12px',
                        cursor: 'pointer',
                        color: '#EF4444',
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
        {!loading && (
          <ShowMore
            shown={keys.length}
            total={list.total}
            hasMore={list.hasMore}
            loading={list.loadingMore}
            failed={list.failed}
            noun="API keys"
            onMore={list.loadMore}
            onRetry={list.retry}
          />
        )}
      </div>

      <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 12 }}>
        Keys grant access scoped to your organisation. Revoke unused keys promptly. Never commit keys to source control.
      </p>
    </div>
  );
}
