'use client';

import { EmptyState, Note } from '@/components/ui';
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

function HistoryItem({ item }: { item: OverrideHistoryItem }) {
  return (
    <div className="ui-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <span className="ui-row-label">{item.field}</span>
        <span className="ui-sub">{new Date(item.createdAt).toLocaleDateString()}</span>
      </div>
      <div style={{ fontSize: 13.5, marginTop: 4 }}>
        <span style={{ color: '#B42318' }}>{item.oldValue ?? 'plan default'}</span>
        {' → '}
        <span style={{ color: '#067647' }}>{item.newValue ?? 'plan default'}</span>
      </div>
      {item.reason && <div className="ui-sub">{item.reason}</div>}
      {item.expiresAt && <div className="ui-sub">Expires {new Date(item.expiresAt).toLocaleDateString()}</div>}
      {item.actorEmail && <div className="ui-sub">by {item.actorEmail}</div>}
    </div>
  );
}

export function OverrideHistoryTab({ orgId }: { orgId: string }) {
  const history = usePagedFetch<OverrideHistoryItem>(`/admin/orgs/${orgId}/overrides`, 'history');
  if (history.loading) return <EmptyState title="Loading history…" />;
  if (history.error) return <Note message={{ ok: false, text: history.error }} />;
  if (history.rows.length === 0) return <EmptyState title="No override history for this organisation" />;
  return (
    <div>
      {history.rows.map((item) => (
        <HistoryItem key={item.id} item={item} />
      ))}
      <ShowMore
        shown={history.rows.length}
        total={history.total}
        hasMore={history.hasMore}
        loading={history.loadingMore}
        onMore={() => void history.loadMore()}
      />
    </div>
  );
}
