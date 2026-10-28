'use client';

import { useEffect, useState } from 'react';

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
  pending: { bg: 'rgba(250,204,21,0.12)', color: '#fbbf24' },
  ready:   { bg: 'rgba(74,222,128,0.12)', color: '#4ade80' },
  failed:  { bg: 'rgba(248,113,113,0.12)', color: '#f87171' },
};

export default function ExportPage() {
  const [exports, setExports]   = useState<ExportRequest[]>([]);
  const [loading, setLoading]   = useState(true);
  const [requesting, setRequesting] = useState(false);

  const hasPending = exports.some(e => e.status === 'pending');

  useEffect(() => {
    fetch('/api/export' satisfies string, { credentials: 'include' })
      .then(r => r.json() as Promise<{ exports: ExportRequest[] }>)
      .then(d => setExports(d.exports))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleRequest() {
    setRequesting(true);
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'csv' }),
      });
      const data = await res.json() as { exportId: string; estimatedReadyAt: string };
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
      setExports(prev => [newExport, ...prev]);
    } catch {
      /* ignore */
    } finally {
      setRequesting(false);
    }
  }

  const card: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--surface-border)',
    borderRadius: 12,
  };

  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold mb-1">Export data</h1>
      <p className="text-slate-400 text-sm mb-8">Download all your ChannelOps data as CSV files.</p>

      {/* Description card */}
      <div style={{ ...card, padding: 20, marginBottom: 24 }}>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-3">What's included</p>
        <ul className="space-y-2">
          {[
            'All announcements and delivery logs',
            'Contact lists (email addresses, phone numbers)',
            'Audit log (all org activity)',
            'Reminder history and confirmation records',
          ].map(item => (
            <li key={item} className="flex items-center gap-2 text-sm text-slate-300">
              <span className="text-green-400 shrink-0">✓</span>
              {item}
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500 mt-4">Ready within 5 minutes for most accounts.</p>
      </div>

      {/* Request button */}
      <div className="mb-8">
        <button
          onClick={handleRequest}
          disabled={requesting || hasPending}
          className="text-sm px-5 py-2.5 rounded-lg font-medium disabled:opacity-50 transition-colors"
          style={{ background: '#1d4ed8', color: '#fff' }}
        >
          {requesting ? 'Requesting…' : hasPending ? 'Export in progress…' : 'Request export →'}
        </button>
        {hasPending && (
          <p className="text-xs text-slate-500 mt-2">
            A new export can be requested once the current one is ready.
          </p>
        )}
      </div>

      {/* Export history */}
      <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-3">Recent exports</h2>

      {loading ? (
        <p className="text-slate-500 text-sm">Loading…</p>
      ) : exports.length === 0 ? (
        <div style={{ ...card, padding: 32, textAlign: 'center' }}>
          <p className="text-slate-400 text-sm">No exports yet.</p>
          <p className="text-slate-600 text-xs mt-1">Request an export above to download your data.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {exports.map(e => (
            <div
              key={e.id}
              style={{ ...card, padding: '14px 16px' }}
              className="flex items-center gap-4"
            >
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">
                  Export — {new Date(e.requestedAt).toLocaleDateString('en-GB', {
                    day: 'numeric', month: 'short', year: 'numeric',
                  })}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {e.status === 'pending' && e.readyAt
                    ? `Ready by ${new Date(e.readyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : e.status === 'ready'
                    ? 'Ready to download'
                    : 'Export failed'}
                </p>
              </div>
              <span
                className="text-xs px-2.5 py-1 rounded-full font-medium shrink-0"
                style={{ background: STATUS_STYLE[e.status].bg, color: STATUS_STYLE[e.status].color }}
              >
                {e.status.charAt(0).toUpperCase() + e.status.slice(1)}
              </span>
              {e.status === 'ready' && e.downloadUrl && (
                <a
                  href={e.downloadUrl}
                  className="text-sm text-blue-400 hover:text-blue-300 transition-colors shrink-0"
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
