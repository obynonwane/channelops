'use client';

import { useEffect, useState } from 'react';
import { analytics } from '../../../../lib/api';
import { useSpace } from '../../../../contexts/SpaceContext';

type PlatformRow = {
  platform: string;
  channelCount: number;
  deliveryRate: number;
  ackRate: number;
  avgResponseHours: number | null;
};

function RateBadge({ rate }: { rate: number }) {
  const color = rate >= 90 ? '#059669' : rate >= 70 ? '#d97706' : '#dc2626';
  const bg = rate >= 90 ? '#ecfdf5' : rate >= 70 ? '#fffbeb' : '#fef2f2';
  return (
    <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 10px', borderRadius: 20, background: bg, color }}>
      {rate}%
    </span>
  );
}

export default function PlatformsPage() {
  const { activeSpaceId } = useSpace();
  const [data, setData] = useState<{ platforms: PlatformRow[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    setError('');
    analytics
      .platforms(activeSpaceId)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load platform data.'))
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  return (
    <div>
      {loading && (
        <div
          style={{
            height: 200,
            background: '#fff',
            border: '1px solid #E5E3DF',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ color: '#9CA3AF', fontSize: 13 }}>Loading platform data…</span>
        </div>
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
                  .platforms(activeSpaceId)
                  .then(setData)
                  .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load platform data.'))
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
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
          <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #E5E3DF' }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>
              Platform Performance Comparison
            </h2>
            <p style={{ fontSize: 13, color: '#6B7280', margin: '4px 0 0' }}>
              Delivery and confirmation rates by platform —{' '}
              <span style={{ color: '#059669', fontWeight: 600 }}>green ≥90%</span>,{' '}
              <span style={{ color: '#d97706', fontWeight: 600 }}>amber ≥70%</span>,{' '}
              <span style={{ color: '#dc2626', fontWeight: 600 }}>red below 70%</span>.
            </p>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}>
              <thead>
                <tr style={{ background: '#F7F6F3' }}>
                  {['Platform', 'Channels', 'Delivery Rate', 'Confirmation Rate', 'Avg Response'].map((h) => (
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
                {data.platforms.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '3rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>
                      Connect channels and send announcements to see platform comparison data.
                    </td>
                  </tr>
                ) : (
                  data.platforms.map((row, i) => (
                    <tr key={row.platform} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                      <td
                        style={{
                          padding: '12px 16px',
                          fontSize: 13,
                          fontWeight: 600,
                          color: '#0F0E0C',
                          borderBottom: '1px solid #F0EEE9',
                          textTransform: 'capitalize',
                        }}
                      >
                        {row.platform.replace('_', ' ')}
                      </td>
                      <td
                        style={{
                          padding: '12px 16px',
                          fontSize: 13,
                          color: '#0F0E0C',
                          borderBottom: '1px solid #F0EEE9',
                        }}
                      >
                        {row.channelCount}
                      </td>
                      <td style={{ padding: '12px 16px', borderBottom: '1px solid #F0EEE9' }}>
                        <RateBadge rate={row.deliveryRate} />
                      </td>
                      <td style={{ padding: '12px 16px', borderBottom: '1px solid #F0EEE9' }}>
                        <RateBadge rate={row.ackRate} />
                      </td>
                      <td
                        style={{
                          padding: '12px 16px',
                          fontSize: 13,
                          color: '#6B7280',
                          borderBottom: '1px solid #F0EEE9',
                        }}
                      >
                        {row.avgResponseHours === null ? '—' : `${row.avgResponseHours}h`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
