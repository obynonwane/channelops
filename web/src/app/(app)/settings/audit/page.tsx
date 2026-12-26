'use client';

import { useEffect, useState, useCallback } from 'react';

type AuditEntry = {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actorId: string | null;
  spaceId: string | null;
  actorName: string | null;
  actorEmail: string | null;
};

const DATE_RANGES = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
  { label: 'All time', days: 0 },
] as const;

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

function formatTs(iso: string) {
  const d = new Date(iso);
  return (
    d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) +
    ' · ' +
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );
}

export default function AuditLogPage() {
  const [rangeDays, setRangeDays] = useState<number>(7);
  const [search, setSearch] = useState('');
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (rangeDays > 0) {
        const from = new Date(Date.now() - rangeDays * 86_400_000).toISOString();
        params.set('from', from);
      }
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(`${BASE}/api/audit?${params.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { entries: AuditEntry[] };
      setEntries(data.entries);
    } catch {
      setError('Failed to load audit log.');
    } finally {
      setLoading(false);
    }
  }, [rangeDays, search]);

  useEffect(() => {
    const t = setTimeout(
      () => {
        void fetchEntries();
      },
      search ? 400 : 0,
    );
    return () => clearTimeout(t);
  }, [fetchEntries, search]);

  const th: React.CSSProperties = {
    padding: '10px 14px',
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: 'var(--color-text-secondary)',
    textAlign: 'left',
    borderBottom: '1px solid var(--surface-border, #E0DDD7)',
    whiteSpace: 'nowrap',
  };

  return (
    <div style={{ maxWidth: 900 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, marginBottom: 4 }}>Audit Log</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            A record of all actions taken in your organisation.
          </p>
        </div>
        <div title="Export">
          <button
            disabled
            style={{
              padding: '8px 16px',
              fontSize: 13,
              borderRadius: 8,
              cursor: 'not-allowed',
              background: 'var(--surface-sub, #F0EEE9)',
              border: '1px solid var(--surface-border, #E0DDD7)',
              color: 'var(--color-text-secondary)',
              opacity: 0.6,
            }}
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        <select
          value={rangeDays}
          onChange={(e) => setRangeDays(Number(e.target.value))}
          className="input"
          style={{ width: 150, fontSize: 13 }}
        >
          {DATE_RANGES.map((r) => (
            <option key={r.label} value={r.days}>
              {r.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          className="input"
          placeholder="Filter by action or resource type…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1, fontSize: 13 }}
        />
      </div>

      {/* Table */}
      <div
        style={{
          background: 'var(--surface, #fff)',
          border: '1px solid var(--surface-border, #E0DDD7)',
          borderRadius: 12,
          overflow: 'hidden',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Time</th>
              <th style={th}>User</th>
              <th style={th}>Action</th>
              <th style={th}>Resource</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={4}
                  style={{
                    padding: '32px 20px',
                    textAlign: 'center',
                    fontSize: 13,
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Loading…
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={4} style={{ padding: '32px 20px', textAlign: 'center', fontSize: 13, color: '#f87171' }}>
                  {error}
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  style={{
                    padding: '32px 20px',
                    textAlign: 'center',
                    fontSize: 13,
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  No audit events found.
                </td>
              </tr>
            ) : (
              entries.map((e, i) => (
                <tr key={e.id} style={{ borderTop: i > 0 ? '1px solid var(--surface-border, #E0DDD7)' : undefined }}>
                  <td
                    style={{
                      padding: '11px 14px',
                      fontSize: 12,
                      color: 'var(--color-text-secondary)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatTs(e.createdAt)}
                  </td>
                  <td style={{ padding: '11px 14px' }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>
                      {e.actorName ?? (e.actorId ? '—' : 'ChannelOps team')}
                    </p>
                    <p style={{ margin: '1px 0 0', fontSize: 11, color: 'var(--color-text-secondary)' }}>
                      {e.actorEmail ?? ''}
                    </p>
                  </td>
                  <td style={{ padding: '11px 14px', fontSize: 13 }}>{e.action}</td>
                  <td style={{ padding: '11px 14px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    {e.targetType ?? '—'}
                    {e.targetId ? ` · ${e.targetId.slice(0, 8)}…` : ''}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p style={{ marginTop: 16, fontSize: 12, color: 'var(--color-text-secondary)', textAlign: 'right' }}>
        Audit log retained for 2 years. Export is available to every customer.
      </p>
    </div>
  );
}
