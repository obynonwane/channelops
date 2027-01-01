'use client';

import { useState } from 'react';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { ShowMore } from '@/components/ShowMore';
import { Card, EmptyState, Note, PageHead, Segmented } from '@/components/ui';
import { plainError, RequestCard, type BotRequest } from './request-card';

type Tab = 'pending' | 'all';

const TABS: { id: Tab; label: string }[] = [
  { id: 'pending', label: 'Waiting' },
  { id: 'all', label: 'All' },
];

export default function BotRequestsPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const list = usePagedFetch<BotRequest>(`/admin/managed-requests?status=${tab}`, 'requests');
  const { rows: requests, loading } = list;
  const error = list.error
    ? plainError(new Error(list.error.replace(/^Error: /, '')), 'Could not load the requests.')
    : '';

  return (
    <div className="ui-page" style={{ maxWidth: 820 }}>
      <PageHead title="Bot and app requests">
        Customers who asked us to make a Telegram bot or a Slack app. Make it, paste the keys, and we tell them.
      </PageHead>
      <div style={{ marginBottom: 16 }}>
        <Segmented options={TABS} value={tab} onChange={setTab} />
      </div>
      <Note message={error ? { ok: false, text: error } : null} />
      {loading && <EmptyState title="Loading…" />}
      {!loading && requests.length === 0 && !error && (
        <Card>
          <EmptyState title={tab === 'pending' ? 'Nothing is waiting' : 'No requests yet'}>
            {tab === 'pending'
              ? 'New requests from customers show up here.'
              : 'Requests appear once a customer makes one.'}
          </EmptyState>
        </Card>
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
