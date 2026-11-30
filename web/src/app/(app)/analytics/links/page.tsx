'use client';

import { useEffect, useState } from 'react';
import { analytics } from '../../../../lib/api';
import { useSpace } from '../../../../contexts/SpaceContext';

type LinksData = {
  topLinks: { shortCode: string; originalUrl: string; clicks: number; uniquePartners: number }[];
  totalClicks: number;
  clickToAckRate: number;
};

export default function LinksPage() {
  const { activeSpaceId } = useSpace();
  const [data, setData] = useState<LinksData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    setError('');
    analytics
      .links(activeSpaceId)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load link click data.'))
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
          <span style={{ color: '#9CA3AF', fontSize: 13 }}>Loading link click data…</span>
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
                  .links(activeSpaceId)
                  .then(setData)
                  .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load link click data.'))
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
          <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
            <div
              style={{
                background: '#fff',
                border: '1px solid #E5E3DF',
                borderRadius: 8,
                padding: '1.25rem 1.5rem',
                minWidth: 160,
              }}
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
                Total Clicks
              </p>
              <p style={{ fontSize: 28, fontWeight: 700, color: '#0F0E0C', margin: 0 }}>
                {data.totalClicks.toLocaleString()}
              </p>
            </div>
            {data.clickToAckRate > 0 && (
              <div
                style={{
                  background: '#fff',
                  border: '1px solid #E5E3DF',
                  borderRadius: 8,
                  padding: '1.25rem 1.5rem',
                  minWidth: 160,
                }}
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
                  Click-to-Confirm Rate
                </p>
                <p style={{ fontSize: 28, fontWeight: 700, color: '#0F0E0C', margin: 0 }}>{data.clickToAckRate}%</p>
              </div>
            )}
          </div>

          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #E5E3DF' }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>Top Tracked Links</h2>
              <p style={{ fontSize: 13, color: '#6B7280', margin: '4px 0 0' }}>
                Links are tracked when you enable link tracking on an announcement.
              </p>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
                <thead>
                  <tr style={{ background: '#F7F6F3' }}>
                    {['URL', 'Short Code', 'Clicks', 'Unique Partners'].map((h) => (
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
                  {data.topLinks.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ padding: '3rem', textAlign: 'center', color: '#6B7280', fontSize: 14 }}>
                        No link clicks yet. Enable link tracking when creating an announcement to start collecting data.
                      </td>
                    </tr>
                  ) : (
                    data.topLinks.map((row, i) => (
                      <tr key={row.shortCode} style={{ background: i % 2 === 1 ? '#FAFAF9' : '#fff' }}>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 13,
                            color: '#0F0E0C',
                            borderBottom: '1px solid #F0EEE9',
                            maxWidth: 280,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <a
                            href={row.originalUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#C84000', textDecoration: 'none' }}
                          >
                            {row.originalUrl}
                          </a>
                        </td>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 12,
                            color: '#6B7280',
                            borderBottom: '1px solid #F0EEE9',
                            fontFamily: 'monospace',
                          }}
                        >
                          {row.shortCode}
                        </td>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 13,
                            fontWeight: 600,
                            color: '#0F0E0C',
                            borderBottom: '1px solid #F0EEE9',
                          }}
                        >
                          {row.clicks.toLocaleString()}
                        </td>
                        <td
                          style={{
                            padding: '10px 16px',
                            fontSize: 13,
                            color: '#0F0E0C',
                            borderBottom: '1px solid #F0EEE9',
                          }}
                        >
                          {row.uniquePartners}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
