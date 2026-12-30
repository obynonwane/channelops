'use client';

import { useState } from 'react';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { ShowMore } from '@/components/ShowMore';
import { plainError, RequestCard, type BotRequest } from './request-card';

type Tab = 'pending' | 'all';

export default function BotRequestsPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const list = usePagedFetch<BotRequest>(`/admin/managed-requests?status=${tab}`, 'requests');
  const { rows: requests, loading } = list;
  const error = list.error
    ? plainError(new Error(list.error.replace(/^Error: /, '')), 'Could not load the requests.')
    : '';

  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Bot and app requests</h1>
      <p style={{ margin: '0 0 1.25rem', fontSize: 13, color: '#6B7280' }}>
        Customers who asked us to make a Telegram bot or a Slack app. Make it, paste the keys, and we tell them.
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['pending', 'all'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            style={{
              padding: '6px 14px',
              borderRadius: 20,
              border: '1px solid #E5E7EB',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === t ? '#0F0E0C' : '#fff',
              color: tab === t ? '#fff' : '#374151',
            }}
          >
            {t === 'pending' ? 'Waiting' : 'All'}
          </button>
        ))}
      </div>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      {loading && <p style={{ fontSize: 13, color: '#6B7280' }}>Loading…</p>}
      {!loading && requests.length === 0 && !error && (
        <p style={{ fontSize: 13, color: '#6B7280' }}>Nothing is waiting.</p>
      )}
      {requests.map((r) => (
        <RequestCard key={r.id} request={r} onDone={list.reload} />
      ))}
      <ShowMore
        shown={requests.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        onMore={() => void list.loadMore()}
      />
    </div>
  );
}
