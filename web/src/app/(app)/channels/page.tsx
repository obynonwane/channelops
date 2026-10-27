'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { channels as api, type Channel } from '../../../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../lib/platform';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';

const TH: React.CSSProperties = {
  padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 500,
  color: 'var(--color-text-secondary)', textTransform: 'uppercase',
  letterSpacing: '0.05em', background: 'var(--color-surface-subtle)',
};

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <tr key={i} className="table-row">
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: '50%', height: 13 }} /></td>
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: 60, height: 13 }} /></td>
          <td style={{ padding: '0 16px' }}><div className="skeleton" style={{ width: 44, height: 20, borderRadius: 4 }} /></td>
        </tr>
      ))}
    </>
  );
}

export default function ChannelsPage() {
  const [rows, setRows] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.list()
      .then(r => setRows(r.channels))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ padding: 32, maxWidth: 960 }}>
      <PageHeader
        title="Channels"
        description="All connected channels across your workspace."
        action={<Link href="/settings/integrations" className="btn btn-secondary">Add channel</Link>}
      />

      <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && rows.length === 0 ? (
          <EmptyState
            icon={
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="var(--color-text-disabled)" strokeWidth="1.5">
                <circle cx="6" cy="16" r="3" />
                <circle cx="26" cy="8" r="3" />
                <circle cx="26" cy="24" r="3" />
                <path d="M9 16L23 9M9 16L23 23" strokeLinecap="round" />
              </svg>
            }
            message="No channels connected yet."
            action={<Link href="/settings/integrations" className="btn btn-primary">Add your first channel</Link>}
          />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                {['Channel', 'Platform', 'Type'].map(h => <th key={h} style={TH}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {loading ? <SkeletonRows /> : rows.map(ch => (
                <tr key={ch.id} className="table-row">
                  <td style={{ padding: '0 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: PLATFORM_COLORS[ch.platform] ?? '#94A3B8', flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{ch.name}</span>
                    </div>
                  </td>
                  <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    {PLATFORM_LABELS[ch.platform] ?? ch.platform}
                  </td>
                  <td style={{ padding: '0 16px' }}>
                    <span className={`badge ${ch.env === 'test' ? 'badge-test' : 'badge-live'}`}>
                      <span className="badge-dot" />
                      {ch.env === 'test' ? 'Test' : 'Live'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
