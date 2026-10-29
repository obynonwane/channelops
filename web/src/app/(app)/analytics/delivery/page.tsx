'use client';

import { useEffect, useState } from 'react';
import { analytics } from '../../../../lib/api';

type DeliveryData = {
  byPlatform: { platform: string; sent: number; delivered: number; failed: number; rate: number }[];
  trend: { date: string; sent: number; delivered: number }[];
  totalSent: number;
  totalDelivered: number;
  totalFailed: number;
};

type Range = '7d' | '30d' | '90d';

const RANGE_DAYS: Record<Range, number> = { '7d': 7, '30d': 30, '90d': 90 };

function StatTile({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}>
      <p style={{ fontSize: 12, color: '#6B7280', fontWeight: 500, margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</p>
      <p style={{ fontSize: 28, fontWeight: 700, color: '#0F0E0C', margin: 0 }}>{value.toLocaleString()}</p>
      {sub && <p style={{ fontSize: 12, color: '#6B7280', margin: '4px 0 0' }}>{sub}</p>}
    </div>
  );
}

export default function DeliveryPage() {
  const [data, setData] = useState<DeliveryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>('30d');

  useEffect(() => {
    setLoading(true);
    const days = RANGE_DAYS[range];
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    analytics.delivery(from).then(setData).catch(console.error).finally(() => setLoading(false));
  }, [range]);

  const overallRate = data && data.totalSent > 0
    ? Math.round((data.totalDelivered / data.totalSent) * 100)
    : 0;

  return (
    <div>
      {/* Range selector */}
      <div style={{ display: 'flex', gap: 6, marginBottom: '1.5rem' }}>
        {(['7d', '30d', '90d'] as Range[]).map(r => (
          <button
            key={r}
            onClick={() => setRange(r)}
            style={{
              padding: '5px 14px', fontSize: 13, borderRadius: 6, cursor: 'pointer', fontWeight: range === r ? 600 : 400,
              background: range === r ? '#C84000' : '#fff',
              color: range === r ? '#fff' : '#6B7280',
              border: `1px solid ${range === r ? '#C84000' : '#E5E3DF'}`,
            }}
          >
            {r === '7d' ? 'Last 7 days' : r === '30d' ? 'Last 30 days' : 'Last 90 days'}
          </button>
        ))}
      </div>

      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200, color: '#6B7280' }}>
          <span>Loading…</span>
        </div>
      )}

      {!loading && data && (
        <>
          {/* Summary tiles */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            <StatTile label="Total Sent" value={data.totalSent} />
            <StatTile label="Delivered" value={data.totalDelivered} sub={`${overallRate}% delivery rate`} />
            <StatTile label="Failed" value={data.totalFailed} />
          </div>

          {/* By platform */}
          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.5rem', marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: '0 0 1rem' }}>By Platform</h2>
            {data.byPlatform.length === 0 && (
              <p style={{ color: '#6B7280', fontSize: 14, textAlign: 'center', padding: '2rem 0' }}>No delivery data for this period.</p>
            )}
            {data.byPlatform.map(row => (
              <div key={row.platform} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 500, color: '#0F0E0C', textTransform: 'capitalize' }}>{row.platform}</span>
                  <span style={{ fontSize: 13, color: '#6B7280' }}>{row.rate}% · {row.sent.toLocaleString()} sent</span>
                </div>
                <div style={{ height: 6, background: '#F7F6F3', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${row.rate}%`, background: row.rate >= 90 ? '#10b981' : row.rate >= 70 ? '#f59e0b' : '#ef4444', borderRadius: 3, transition: 'width 400ms' }} />
                </div>
              </div>
            ))}
          </div>

          {/* Trend table */}
          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #E5E3DF' }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>Daily Trend</h2>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#F7F6F3' }}>
                    {['Date', 'Sent', 'Delivered', 'Rate'].map(h => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', borderBottom: '1px solid #E5E3DF' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.trend.length === 0 && (
                    <tr><td colSpan={4} style={{ padding: '2rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>No data</td></tr>
                  )}
                  {data.trend.map((row, i) => {
                    const rate = row.sent > 0 ? Math.round((row.delivered / row.sent) * 100) : 0;
                    return (
                      <tr key={row.date} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                        <td style={{ padding: '10px 16px', fontSize: 13, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.date}</td>
                        <td style={{ padding: '10px 16px', fontSize: 13, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.sent.toLocaleString()}</td>
                        <td style={{ padding: '10px 16px', fontSize: 13, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.delivered.toLocaleString()}</td>
                        <td style={{ padding: '10px 16px', fontSize: 13, borderBottom: '1px solid #F0EEE9' }}>
                          <span style={{ fontWeight: 600, color: rate >= 90 ? '#059669' : rate >= 70 ? '#d97706' : '#dc2626' }}>{rate}%</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
