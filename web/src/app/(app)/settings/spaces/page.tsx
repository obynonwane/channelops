'use client';

import { useEffect, useState } from 'react';
import { spaces, type Space } from '../../../../lib/api';
import { EmailSenderPanel } from '../../../../components/EmailSenderPanel';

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
                Space name <span style={{ color: 'var(--color-brand, var(--color-brand))' }}>*</span>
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
                        color: 'var(--color-brand, var(--color-brand))',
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
                    color: 'var(--color-brand, var(--color-brand))',
                    textDecoration: 'none',
                    padding: '6px 14px',
                    borderRadius: 7,
                    border: '1px solid var(--color-brand, var(--color-brand))',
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
