'use client';

import { useEffect, useState } from 'react';
import { PublicPage } from '../../components/PublicLayout';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const SURF2 = '#F7F6F3';

const STATUS_META: Record<string, { bg: string; text: string; dot: string; label: string; border: string }> = {
  operational: { bg: '#F0FDF4', text: '#15803D', dot: '#16A34A', label: 'Operational', border: '#BBF7D0' },
  degraded: { bg: '#FFFBEB', text: '#B45309', dot: '#D97706', label: 'Degraded', border: '#FDE68A' },
  outage: { bg: '#FEF2F2', text: '#DC2626', dot: '#EF4444', label: 'Outage', border: '#FECACA' },
  maintenance: { bg: '#EFF6FF', text: '#2563EB', dot: '#3B82F6', label: 'Maintenance', border: '#BFDBFE' },
};

type StatusData = {
  uptime: string;
  avgResponseMs: number;
  checksTotal: number;
  checksUp: number;
  recentFailures: Array<{
    monitorId: string;
    checkedAt: string;
    statusCode: number | null;
    error: string | null;
    responseTimeMs: number | null;
  }>;
  monitorCount: number;
  generatedAt: string;
};

type HistoryDay = { day: string; total: number; up: number };

export default function StatusPage() {
  const [data, setData] = useState<StatusData | null>(null);
  const [history, setHistory] = useState<HistoryDay[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const apiBase = process.env['NEXT_PUBLIC_API_URL'] ?? '';
    Promise.all([
      fetch(`${apiBase}/api/status`).then((r) => (r.ok ? (r.json() as Promise<StatusData>) : null)),
      fetch(`${apiBase}/api/status/history?days=90`).then((r) =>
        r.ok ? (r.json() as Promise<{ history: HistoryDay[] }>) : null,
      ),
    ])
      .then(([status, hist]) => {
        if (status) setData(status);
        if (hist) setHistory(hist.history);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const uptime = data?.uptime ?? '—';
  const avgMs = data ? `${data.avgResponseMs} ms` : '—';
  const hasFailures = (data?.recentFailures.length ?? 0) > 0;

  const STATS = [
    { label: 'Uptime (90 days)', value: uptime },
    { label: 'Avg. response time', value: avgMs },
    { label: 'Checks total (90 days)', value: data ? data.checksTotal.toLocaleString() : '—' },
    { label: 'Recent failures (24h)', value: data ? String(data.recentFailures.length) : '—' },
  ];

  // Build 90-day grid from history (fill gaps with "no data" = grey)
  const historyGrid = Array.from({ length: 90 }, (_, i) => {
    const daysAgo = 89 - i;
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const dayStr = d.toISOString().slice(0, 10);
    const entry = history.find((h) => h.day === dayStr);
    if (!entry) return { dayStr, color: '#D1CEC9', label: dayStr };
    const pct = entry.total > 0 ? entry.up / entry.total : 1;
    const color = pct >= 0.99 ? '#16A34A' : pct >= 0.95 ? '#D97706' : '#EF4444';
    return { dayStr, color, label: `${dayStr}: ${Math.round(pct * 100)}% up` };
  });

  return (
    <PublicPage>
      {/* ── Hero ── */}
      <div
        style={{
          borderBottom: `1px solid ${BORDER}`,
          padding: '64px 60px 48px',
          background: SURF,
          textAlign: 'center',
        }}
      >
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              background: hasFailures ? '#FEF2F2' : '#F0FDF4',
              border: `1px solid ${hasFailures ? '#FECACA' : '#BBF7D0'}`,
              borderRadius: 100,
              padding: '8px 22px',
              marginBottom: 28,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: hasFailures ? '#EF4444' : '#16A34A',
                boxShadow: `0 0 0 3px ${hasFailures ? '#FEE2E2' : '#DCFCE7'}`,
              }}
            />
            <span style={{ fontSize: 14, fontWeight: 600, color: hasFailures ? '#DC2626' : '#15803D' }}>
              {loading ? 'Checking status…' : hasFailures ? 'Incidents in progress' : 'All systems operational'}
            </span>
          </div>

          <h1
            style={{
              fontSize: 44,
              fontWeight: 800,
              letterSpacing: '-0.035em',
              color: INK,
              margin: '0 0 14px',
              lineHeight: 1.1,
            }}
          >
            System status
          </h1>
          <p style={{ fontSize: 16, color: SUB, margin: 0, lineHeight: 1.6 }}>
            Live status for every ChannelOps service. Updated continuously.
          </p>
        </div>
      </div>

      {/* ── Stats row ── */}
      <div style={{ background: SURF2, borderBottom: `1px solid ${BORDER}` }}>
        <div
          style={{
            maxWidth: 1000,
            margin: '0 auto',
            padding: '0 60px',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
          }}
        >
          {STATS.map((s, i) => (
            <div
              key={s.label}
              style={{
                padding: '28px 0',
                borderLeft: i > 0 ? `1px solid ${BORDER}` : undefined,
                paddingLeft: i > 0 ? 32 : 0,
                paddingRight: 32,
              }}
            >
              <p style={{ fontSize: 28, fontWeight: 800, color: INK, margin: '0 0 4px', letterSpacing: '-0.03em' }}>
                {s.value}
              </p>
              <p style={{ fontSize: 13, color: DIS, margin: 0 }}>{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '48px 60px 80px' }}>
        {/* ── 90-day history ── */}
        <div style={{ marginBottom: 48 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: INK, margin: 0 }}>90-day history</h2>
            <span style={{ fontSize: 13, color: DIS }}>
              {history.length === 0 ? 'No data yet' : hasFailures ? 'Some degraded days' : 'No incidents'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 3, flexWrap: 'nowrap', overflowX: 'auto' }}>
            {historyGrid.map((h) => (
              <div
                key={h.dayStr}
                title={h.label}
                style={{
                  flex: '1 0 6px',
                  height: 28,
                  borderRadius: 3,
                  background: h.color,
                  minWidth: 6,
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            <span style={{ fontSize: 11, color: DIS }}>90 days ago</span>
            <span style={{ fontSize: 11, color: DIS }}>Today</span>
          </div>
        </div>

        {/* ── Recent failures ── */}
        {hasFailures && (
          <div style={{ marginBottom: 48 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: INK, margin: '0 0 16px' }}>
              Recent failures (last 24h)
            </h2>
            <div style={{ border: `1px solid #FECACA`, borderRadius: 10, overflow: 'hidden', background: SURF }}>
              {data!.recentFailures.map((f, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 16,
                    padding: '14px 24px',
                    borderTop: i > 0 ? `1px solid ${BORDER}` : undefined,
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#EF4444',
                      flexShrink: 0,
                      marginTop: 4,
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: INK, margin: '0 0 2px' }}>
                      Monitor {f.monitorId.slice(0, 8)}
                      {f.statusCode ? ` — HTTP ${f.statusCode}` : ''}
                    </p>
                    <p style={{ fontSize: 12, color: DIS, margin: 0 }}>
                      {f.error ?? 'Check failed'} · {new Date(f.checkedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Incident history ── */}
        {!hasFailures && (
          <div style={{ marginTop: 0 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: INK, margin: '0 0 16px' }}>Recent incidents</h2>
            <div
              style={{
                background: SURF,
                border: `1px solid ${BORDER}`,
                borderRadius: 10,
                padding: '48px 24px',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px',
                  fontSize: 22,
                }}
              >
                ✓
              </div>
              <p style={{ fontSize: 15, fontWeight: 600, color: MED, margin: '0 0 6px' }}>
                No incidents in the last 90 days
              </p>
              <p style={{ fontSize: 13, color: DIS, margin: 0 }}>We&apos;ll post updates here if anything changes.</p>
            </div>
          </div>
        )}

        {/* ── Subscribe ── */}
        <p style={{ fontSize: 13, color: DIS, textAlign: 'center', marginTop: 32 }}>
          Get incident alerts by email —{' '}
          <a href="mailto:hello@channelops.io" style={{ color: '#C84000', textDecoration: 'none' }}>
            hello@channelops.io
          </a>
        </p>
      </div>
    </PublicPage>
  );
}
