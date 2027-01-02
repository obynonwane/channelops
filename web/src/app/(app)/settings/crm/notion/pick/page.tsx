'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type NotionDatabase = { id: string; name: string };

export default function NotionPickPage() {
  const router = useRouter();
  const [databases, setDatabases] = useState<NotionDatabase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`${BASE}/api/crm/notion/databases`, { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) {
          const body = (await r.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `Failed to load databases (${r.status})`);
        }
        return r.json() as Promise<{ databases?: NotionDatabase[]; error?: string }>;
      })
      .then((d) => {
        if (d.error) {
          setError(d.error);
          return;
        }
        setDatabases(d.databases ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load databases'))
      .finally(() => setLoading(false));
  }, []);

  async function handleConfirm() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/crm/notion/select-database`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ databaseId: selected }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (data.error) {
        setError(data.error);
        return;
      }
      router.push('/settings/crm?connected=notion');
    } catch {
      setError('Failed to save selection');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="p-8 max-w-lg">
      <Link href="/settings/crm" className="text-xs text-slate-500 hover:text-slate-900 flex items-center gap-1 mb-6">
        ← Back to CRM settings
      </Link>

      <h1 className="text-2xl font-bold mb-1">Choose a Notion database</h1>
      <p className="text-sm text-slate-600 mb-8">
        Select the database you want to sync contacts from. Each row becomes a Sako partner.
      </p>

      {error && (
        <div
          style={{
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            fontSize: 13,
            color: '#FCA5A5',
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              style={{
                height: 56,
                background: 'var(--surface)',
                border: '1px solid var(--surface-border)',
                borderRadius: 10,
                animation: 'pulse 1.5s infinite',
              }}
            />
          ))}
        </div>
      ) : databases.length === 0 ? (
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--surface-border)',
            borderRadius: 12,
            padding: 24,
            textAlign: 'center',
          }}
        >
          <p className="text-sm text-slate-600 mb-2">No databases found</p>
          <p className="text-xs text-slate-500">
            Make sure you shared at least one Notion database with the Sako integration during authorisation.
          </p>
          <a
            href="/settings/crm"
            className="text-xs text-[var(--color-brand)] hover:text-[var(--color-brand-hover)] mt-4 block"
          >
            Reconnect Notion →
          </a>
        </div>
      ) : (
        <>
          <div className="space-y-2 mb-6">
            {databases.map((db) => (
              <button
                key={db.id}
                onClick={() => setSelected(db.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 16px',
                  background: 'var(--surface)',
                  border: `1px solid ${selected === db.id ? 'var(--color-brand)' : 'var(--surface-border)'}`,
                  borderRadius: 10,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'border-color 0.15s',
                }}
              >
                <span style={{ fontSize: 20 }}>⬜</span>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 500, color: 'inherit', margin: 0 }}>{db.name}</p>
                  <p style={{ fontSize: 11, color: '#64748B', margin: 0, marginTop: 2, fontFamily: 'monospace' }}>
                    {db.id}
                  </p>
                </div>
                {selected === db.id && (
                  <span style={{ color: 'var(--color-brand)', fontSize: 16, flexShrink: 0 }}>✓</span>
                )}
              </button>
            ))}
          </div>

          <button
            onClick={handleConfirm}
            disabled={!selected || saving}
            style={{
              width: '100%',
              background: selected ? 'var(--color-brand)' : 'rgba(var(--color-brand-rgb), 0.3)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: '12px',
              fontSize: 14,
              fontWeight: 600,
              cursor: selected ? 'pointer' : 'not-allowed',
              opacity: saving ? 0.7 : 1,
              transition: 'background 0.15s',
            }}
          >
            {saving ? 'Connecting…' : 'Use this database'}
          </button>
        </>
      )}
    </div>
  );
}
