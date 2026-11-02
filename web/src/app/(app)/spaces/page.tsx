'use client';

import { useEffect, useState } from 'react';
import { spaces as api, type Space } from '../../../lib/api';
import { useSpace } from '../../../contexts/SpaceContext';

type DirectorySpace = Space & { isMember: boolean };

export default function SpacesDirectoryPage() {
  const [list, setList] = useState<DirectorySpace[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const { refresh, setActiveSpaceId } = useSpace();

  const load = async () => {
    setLoading(true);
    try {
      const { spaces } = await api.directory();
      setList(spaces as DirectorySpace[]);
    } catch { /* silent */ }
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const join = async (id: string) => {
    setBusy(id);
    try {
      await api.join(id);
      await Promise.all([load(), refresh()]);
      setActiveSpaceId(id);
    } catch { /* silent */ }
    setBusy(null);
  };

  const leave = async (id: string) => {
    setBusy(id);
    try {
      await api.leave(id);
      await Promise.all([load(), refresh()]);
    } catch { /* silent */ }
    setBusy(null);
  };

  return (
    <div style={{ padding: '32px 40px', maxWidth: 720 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text)' }}>Spaces</h1>
      <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: '0 0 28px' }}>
        Join the spaces relevant to your work. Each space has its own channels, contacts, and announcements.
      </p>

      {loading && <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Loading…</p>}

      {!loading && list.map(s => (
        <div key={s.id} style={{
          padding: '16px 20px', marginBottom: 10, borderRadius: 10,
          border: `1px solid ${s.isMember ? '#C84000' : 'var(--color-border)'}`,
          background: s.isMember ? 'rgba(200,64,0,0.04)' : 'var(--color-surface)',
          display: 'flex', alignItems: 'center', gap: 16,
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
              <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-text)' }}>{s.name}</span>
              {s.isMember && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: 'rgba(200,64,0,0.12)', color: '#C84000' }}>JOINED</span>
              )}
            </div>
            {s.description && (
              <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>{s.description}</p>
            )}
          </div>
          <div>
            {s.isMember ? (
              <button
                onClick={() => void leave(s.id)}
                disabled={busy === s.id}
                style={{ padding: '6px 14px', fontSize: 13, fontWeight: 600, borderRadius: 6, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
              >
                {busy === s.id ? '…' : 'Leave'}
              </button>
            ) : (
              <button
                onClick={() => void join(s.id)}
                disabled={busy === s.id}
                style={{ padding: '6px 14px', fontSize: 13, fontWeight: 600, borderRadius: 6, border: 'none', background: '#C84000', color: '#fff', cursor: 'pointer' }}
              >
                {busy === s.id ? '…' : 'Join'}
              </button>
            )}
          </div>
        </div>
      ))}

      {!loading && list.length === 0 && (
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>No spaces yet. Create one in Settings → Spaces.</p>
      )}
    </div>
  );
}
