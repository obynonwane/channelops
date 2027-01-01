'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Btn, Card, EmptyState, Note, PageHead, Table } from '@/components/ui';
import { errorText } from '../credit-settings/shared';

type Rejection = { id: string; provider: string; providerMessageId: string; reason: string; receivedAt: string };
type Page = { items: Rejection[]; nextCursor: string | null };

const REASONS: Record<string, string> = {
  unknown_address: 'Sent to an address we never made',
  deleted_thread: 'The conversation it answered was deleted',
  too_large: 'The message was too large',
  signature: 'It could not be checked as genuine',
  spam: 'Marked as spam by the sender check',
  unreadable: 'The message could not be read',
};

export default function InboundRejectionsPage() {
  const [items, setItems] = useState<Rejection[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (cursor?: string) => {
    setBusy(true);
    try {
      const query = cursor ? `?limit=50&cursor=${encodeURIComponent(cursor)}` : '?limit=50';
      const page = await adminFetch<Page>(`/admin/inbound-rejections${query}`);
      setItems((before) => (cursor && before ? [...before, ...page.items] : page.items));
      setNext(page.nextCursor);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="ui-page">
      <PageHead title="Rejected replies">
        Email that reached a reply address and was turned away. Only the message id, the time and the reason are kept:
        no sender, no subject, no text. Newest first.
      </PageHead>
      <Note message={error ? { ok: false, text: error } : null} />
      <Card>
        {items === null && !error && <EmptyState title="Loading…" />}
        {items && items.length === 0 && (
          <EmptyState title="Nothing has been rejected">Turned-away replies show up here.</EmptyState>
        )}
        {items && items.length > 0 && (
          <Table headers={['Received', 'Reason', 'Provider', 'Message id']}>
            {items.map((r) => (
              <tr key={r.id} className="ui-tr">
                <td className="ui-num">{new Date(r.receivedAt).toLocaleString()}</td>
                <td>{REASONS[r.reason] ?? r.reason}</td>
                <td>{r.provider}</td>
                <td className="ui-mono" style={{ wordBreak: 'break-all' }}>
                  {r.providerMessageId}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {next && (
        <p>
          <Btn variant="secondary" disabled={busy} onClick={() => void load(next)}>
            {busy ? 'Loading…' : 'Show older'}
          </Btn>
        </p>
      )}
    </div>
  );
}
