'use client';

import { ShowMore } from '@/components/ShowMore';
import { usePagedFetch } from '@/lib/use-paged-fetch';

type OverrideHistoryItem = {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  reason: string;
  expiresAt: string | null;
  actorEmail: string | null;
  createdAt: string;
};

export function OverrideHistoryTab({ orgId }: { orgId: string }) {
  const history = usePagedFetch<OverrideHistoryItem>(`/admin/orgs/${orgId}/overrides`, 'history');
  const overrideHistory = history.rows;
  return (
    <div>
      {history.loading ? (
        <p style={{ fontSize: 13, color: '#666' }}>Loading history…</p>
      ) : history.error ? (
        <p style={{ fontSize: 13, color: '#C84000' }}>{history.error}</p>
      ) : overrideHistory.length === 0 ? (
        <p style={{ fontSize: 13, color: '#aaa' }}>No override history for this organisation.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          {overrideHistory.map((item) => (
            <div
              key={item.id}
              style={{
                borderBottom: '1px solid #E5E3DF',
                paddingBottom: '0.75rem',
                marginBottom: '0.75rem',
                fontSize: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span style={{ fontWeight: 700, color: '#0F0E0C' }}>{item.field}</span>
                <span style={{ color: '#aaa', fontSize: 11 }}>{new Date(item.createdAt).toLocaleDateString()}</span>
              </div>
              <div style={{ color: '#555', marginBottom: 2 }}>
                <span style={{ color: '#DC2626' }}>{item.oldValue ?? 'plan default'}</span>
                {' → '}
                <span style={{ color: '#059669' }}>{item.newValue ?? 'plan default'}</span>
              </div>
              {item.reason && <div style={{ color: '#888', fontStyle: 'italic', marginBottom: 2 }}>{item.reason}</div>}
              {item.expiresAt && (
                <div style={{ color: '#aaa', fontSize: 11 }}>
                  Expires {new Date(item.expiresAt).toLocaleDateString()}
                </div>
              )}
              {item.actorEmail && <div style={{ color: '#aaa', fontSize: 11 }}>by {item.actorEmail}</div>}
            </div>
          ))}
        </div>
      )}
      <ShowMore
        shown={overrideHistory.length}
        total={history.total}
        hasMore={history.hasMore}
        loading={history.loadingMore}
        onMore={() => void history.loadMore()}
      />
    </div>
  );
}
