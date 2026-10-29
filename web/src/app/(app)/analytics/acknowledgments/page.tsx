'use client';

import { useEffect, useState } from 'react';
import { analytics } from '../../../../lib/api';

type AckData = {
  overall: { requested: number; confirmed: number; rate: number };
  byPartner: { partnerId: string; name: string; confirmed: number; total: number; rate: number }[];
  trend: { date: string; rate: number }[];
};

export default function AcknowledgmentsPage() {
  const [data, setData] = useState<AckData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analytics.acknowledgments().then(setData).catch(console.error).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200, color: '#6B7280' }}>
          <span>Loading…</span>
        </div>
      )}
      {!loading && data && (
        <>
          {/* Summary */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            {[
              { label: 'Total Requested', value: data.overall.requested },
              { label: 'Confirmed', value: data.overall.confirmed },
              { label: 'Confirmation Rate', value: `${data.overall.rate}%` },
            ].map(tile => (
              <div key={tile.label} style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}>
                <p style={{ fontSize: 12, color: '#6B7280', fontWeight: 500, margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tile.label}</p>
                <p style={{ fontSize: 28, fontWeight: 700, color: '#0F0E0C', margin: 0 }}>{tile.value}</p>
              </div>
            ))}
          </div>

          {/* By partner */}
          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden', marginBottom: '1.5rem' }}>
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #E5E3DF' }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>By Partner</h2>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#F7F6F3' }}>
                    {['Partner', 'Confirmed', 'Total', 'Rate', 'Status'].map(h => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', borderBottom: '1px solid #E5E3DF' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.byPartner.length === 0 && (
                    <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>No acknowledgment data yet.</td></tr>
                  )}
                  {data.byPartner.map((row, i) => (
                    <tr key={row.partnerId} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                      <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 500, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.name}</td>
                      <td style={{ padding: '10px 16px', fontSize: 13, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.confirmed}</td>
                      <td style={{ padding: '10px 16px', fontSize: 13, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.total}</td>
                      <td style={{ padding: '10px 16px', fontSize: 13, borderBottom: '1px solid #F0EEE9' }}>
                        <span style={{ fontWeight: 600, color: row.rate >= 75 ? '#059669' : row.rate >= 50 ? '#d97706' : '#dc2626' }}>{row.rate}%</span>
                      </td>
                      <td style={{ padding: '10px 16px', borderBottom: '1px solid #F0EEE9' }}>
                        {row.rate < 50 && (
                          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: '#fef2f2', color: '#dc2626' }}>At Risk</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Weekly trend */}
          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #E5E3DF' }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>Weekly Trend</h2>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#F7F6F3' }}>
                  {['Week of', 'Confirmation Rate'].map(h => (
                    <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#6B7280', letterSpacing: '0.05em', textTransform: 'uppercase', borderBottom: '1px solid #E5E3DF' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.trend.length === 0 && (
                  <tr><td colSpan={2} style={{ padding: '2rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>No data yet.</td></tr>
                )}
                {data.trend.map((row, i) => (
                  <tr key={row.date} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                    <td style={{ padding: '10px 16px', fontSize: 13, color: '#0F0E0C', borderBottom: '1px solid #F0EEE9' }}>{row.date}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13, borderBottom: '1px solid #F0EEE9' }}>
                      <span style={{ fontWeight: 600, color: row.rate >= 75 ? '#059669' : row.rate >= 50 ? '#d97706' : '#dc2626' }}>{row.rate}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
