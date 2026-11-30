'use client';

import { useEffect, useState } from 'react';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type ExportStatus = 'pending' | 'ready' | 'failed';

type ExportRequest = {
  id: string;
  status: ExportStatus;
  requestedAt: string;
  readyAt: string | null;
  downloadUrl: string | null;
  includedData: string[];
};

const STATUS_STYLE: Record<ExportStatus, { bg: string; color: string }> = {
  pending: { bg: '#FFFBEB', color: '#D97706' },
  ready: { bg: '#DCFCE7', color: '#15803D' },
  failed: { bg: '#FEF2F2', color: '#DC2626' },
};

export default function ExportPage() {
  const [exports, setExports] = useState<ExportRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState('');

  const hasPending = exports.some((e) => e.status === 'pending');

  useEffect(() => {
    fetch(`${BASE}/api/export`, { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ exports: ExportRequest[] }>;
      })
      .then((d) => setExports(d.exports ?? []))
      .catch(() => setError('Failed to load export history.'))
      .finally(() => setLoading(false));
  }, []);

  async function handleRequest() {
    setRequesting(true);
    setError('');
    try {
      const res = await fetch(`${BASE}/api/export`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'csv' }),
      });
      const data = (await res.json()) as { exportId: string; estimatedReadyAt: string };
      const newExport: ExportRequest = {
        id: data.exportId,
        status: 'pending',
        requestedAt: new Date().toISOString(),
        readyAt: data.estimatedReadyAt,
        downloadUrl: null,
        includedData: [
          'Announcements & delivery logs',
          'Contact lists (email, phone)',
          'Audit log',
          'Reminder history & confirmation records',
        ],
      };
      setExports((prev) => [newExport, ...prev]);
    } catch {
      setError('Export request failed. Please try again.');
    } finally {
      setRequesting(false);
    }
  }

  const card: React.CSSProperties = {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 12,
  };

  return (
    <div style={{ maxWidth: 640 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>Export data</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Download all your ChannelOps data as CSV files.
        </p>
      </div>

      {error && (
        <div
          style={{
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            fontSize: 13,
            color: '#DC2626',
          }}
        >
          {error}
        </div>
      )}

      {/* Description card */}
      <div style={{ ...card, padding: 20, marginBottom: 24 }}>
        <p
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--color-text-secondary)',
            textTransform: 'uppercase',
            letterSpacing: '0.07em',
            marginBottom: 12,
          }}
        >
          What&apos;s included
        </p>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[
            'All announcements and delivery logs',
            'Contact lists (email addresses, phone numbers)',
            'Audit log (all org activity)',
            'Reminder history and confirmation records',
          ].map((item) => (
            <li
              key={item}
              style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text)' }}
            >
              <span style={{ color: '#16A34A', flexShrink: 0, fontWeight: 700 }}>✓</span>
              {item}
            </li>
          ))}
        </ul>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 12 }}>
          Ready within 5 minutes for most accounts.
        </p>
      </div>

      {/* Request button */}
      <div style={{ marginBottom: 32 }}>
        <button
          onClick={handleRequest}
          disabled={requesting || hasPending}
          className="btn btn-primary"
          style={{ fontSize: 13, padding: '10px 20px' }}
        >
          {requesting ? 'Requesting…' : hasPending ? 'Export in progress…' : 'Request export →'}
        </button>
        {hasPending && (
          <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 8 }}>
            A new export can be requested once the current one is ready.
          </p>
        )}
      </div>

      {/* Export history */}
      <h2
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: 'var(--color-text-secondary)',
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
          marginBottom: 12,
        }}
      >
        Recent exports
      </h2>

      {loading ? (
        <div style={card}>
          {[1, 2].map((i) => (
            <div key={i} className="skeleton" style={{ width: '100%', height: 50, margin: '8px 0' }} />
          ))}
        </div>
      ) : exports.length === 0 ? (
        <div style={{ ...card, padding: 32, textAlign: 'center' }}>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>No exports yet.</p>
          <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', marginTop: 4 }}>
            Request an export above to download your data.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {exports.map((e) => (
            <div key={e.id} style={{ ...card, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>
                  Export —{' '}
                  {new Date(e.requestedAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                  {e.status === 'pending' && e.readyAt
                    ? `Ready by ${new Date(e.readyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : e.status === 'ready'
                      ? 'Ready to download'
                      : 'Export failed'}
                </p>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 10px',
                  borderRadius: 20,
                  flexShrink: 0,
                  background: STATUS_STYLE[e.status].bg,
                  color: STATUS_STYLE[e.status].color,
                }}
              >
                {e.status.charAt(0).toUpperCase() + e.status.slice(1)}
              </span>
              {e.status === 'ready' && e.downloadUrl && (
                <a
                  href={e.downloadUrl}
                  style={{
                    fontSize: 13,
                    color: 'var(--color-brand)',
                    textDecoration: 'none',
                    flexShrink: 0,
                    fontWeight: 500,
                  }}
                >
                  Download →
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-600 mt-6">Data retained for 30 days after export request.</p>
    </div>
  );
}
