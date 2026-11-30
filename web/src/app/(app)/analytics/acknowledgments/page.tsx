'use client';

import { useEffect, useState } from 'react';
import { analytics } from '../../../../lib/api';
import { useSpace } from '../../../../contexts/SpaceContext';

type AckData = {
  overall: { requested: number; confirmed: number; rate: number };
  byPartner: { partnerId: string; name: string; confirmed: number; total: number; rate: number }[];
  trend: { date: string; rate: number }[];
};

function SkeletonTile() {
  return (
    <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}>
      <div style={{ height: 12, width: '50%', background: '#F0EEE9', borderRadius: 4, marginBottom: 10 }} />
      <div style={{ height: 28, width: '40%', background: '#F0EEE9', borderRadius: 4 }} />
    </div>
  );
}

export default function AcknowledgmentsPage() {
  const { activeSpaceId } = useSpace();
  const [data, setData] = useState<AckData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    setError('');
    analytics
      .acknowledgments(activeSpaceId)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load confirmation data.'))
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  return (
    <div>
      {loading && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            <SkeletonTile />
            <SkeletonTile />
            <SkeletonTile />
          </div>
          <div
            style={{
              height: 180,
              background: '#fff',
              border: '1px solid #E5E3DF',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ color: '#9CA3AF', fontSize: 13 }}>Loading confirmation data…</span>
          </div>
        </>
      )}

      {!loading && error && (
        <div
          style={{
            textAlign: 'center',
            padding: '3rem',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
          }}
        >
          <p style={{ fontSize: 14, color: '#dc2626', margin: '0 0 1rem' }}>{error}</p>
          <button
            onClick={() => {
              if (activeSpaceId) {
                setLoading(true);
                setError('');
                analytics
                  .acknowledgments(activeSpaceId)
                  .then(setData)
                  .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load confirmation data.'))
                  .finally(() => setLoading(false));
              }
            }}
            style={{
              background: '#C84000',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              padding: '8px 20px',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <>
          {/* Summary */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            {[
              { label: 'Total Requested', value: String(data.overall.requested) },
              { label: 'Confirmed', value: String(data.overall.confirmed) },
              { label: 'Confirmation Rate', value: `${data.overall.rate}%` },
            ].map((tile) => (
              <div
                key={tile.label}
                style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}
              >
                <p
                  style={{
                    fontSize: 12,
                    color: '#6B7280',
                    fontWeight: 500,
                    margin: '0 0 6px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  {tile.label}
                </p>
                <p style={{ fontSize: 28, fontWeight: 700, color: '#0F0E0C', margin: 0 }}>{tile.value}</p>
              </div>
            ))}
          </div>

          {/* By partner */}
          <div
            style={{
              background: '#fff',
              border: '1px solid #E5E3DF',
              borderRadius: 8,
              overflow: 'hidden',
              marginBottom: '1.5rem',
            }}
          >
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #E5E3DF' }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>By Partner</h2>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
                <thead>
                  <tr style={{ background: '#F7F6F3' }}>
                    {['Partner', 'Confirmed', 'Total', 'Rate', 'Status'].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: '10px 16px',
                          textAlign: 'left',
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#6B7280',
                          letterSpacing: '0.05em',
                          textTransform: 'uppercase',
                          borderBottom: '1px solid #E5E3DF',
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.byPartner.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>
                        No confirmation data yet. Send a reminder to start tracking.
                      </td>
                    </tr>
                  ) : (
                    data.byPartner.map((row, i) => (
                      <tr key={row.partnerId} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 13,
                            fontWeight: 500,
                            color: '#0F0E0C',
                            borderBottom: '1px solid #F0EEE9',
                          }}
                        >
                          {row.name}
                        </td>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 13,
                            color: '#0F0E0C',
                            borderBottom: '1px solid #F0EEE9',
                          }}
                        >
                          {row.confirmed}
                        </td>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 13,
                            color: '#0F0E0C',
                            borderBottom: '1px solid #F0EEE9',
                          }}
                        >
                          {row.total}
                        </td>
                        <td style={{ padding: '10px 16px', fontSize: 13, borderBottom: '1px solid #F0EEE9' }}>
                          <span
                            style={{
                              fontWeight: 600,
                              color: row.rate >= 75 ? '#059669' : row.rate >= 50 ? '#d97706' : '#dc2626',
                            }}
                          >
                            {row.rate}%
                          </span>
                        </td>
                        <td style={{ padding: '10px 16px', borderBottom: '1px solid #F0EEE9' }}>
                          {row.rate < 50 && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: 20,
                                background: '#fef2f2',
                                color: '#dc2626',
                              }}
                            >
                              Needs attention
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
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
                  {['Week of', 'Confirmation Rate'].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '10px 16px',
                        textAlign: 'left',
                        fontSize: 12,
                        fontWeight: 600,
                        color: '#6B7280',
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                        borderBottom: '1px solid #E5E3DF',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.trend.length === 0 ? (
                  <tr>
                    <td colSpan={2} style={{ padding: '2rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>
                      No weekly data yet.
                    </td>
                  </tr>
                ) : (
                  data.trend.map((row, i) => (
                    <tr key={row.date} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                      <td
                        style={{
                          padding: '10px 16px',
                          fontSize: 13,
                          color: '#0F0E0C',
                          borderBottom: '1px solid #F0EEE9',
                        }}
                      >
                        {row.date}
                      </td>
                      <td style={{ padding: '10px 16px', fontSize: 13, borderBottom: '1px solid #F0EEE9' }}>
                        <span
                          style={{
                            fontWeight: 600,
                            color: row.rate >= 75 ? '#059669' : row.rate >= 50 ? '#d97706' : '#dc2626',
                          }}
                        >
                          {row.rate}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
