'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { button, errorText } from '../credit-settings/shared';

type Rejection = { id: string; provider: string; providerMessageId: string; reason: string; receivedAt: string };
type Page = { items: Rejection[]; nextCursor: string | null };

const REASONS: Record<string, string> = {
  unknown_address: 'Sent to an address we never made',
  deleted_thread: 'Sent to a conversation that was deleted',
  too_large: 'Too large',
  signature: 'Signature did not match',
  spam: 'Marked as spam by the sender check',
};

const cell: React.CSSProperties = { padding: '8px 4px', verticalAlign: 'top' };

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
    <div>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Rejected replies</h1>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#6B7280' }}>
        Email that reached a reply address and was turned away. Only the message id, the time and the reason are kept:
        no sender, no subject, no text. Newest first.
      </p>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      {items && items.length === 0 && <p style={{ fontSize: 13, color: '#6B7280' }}>Nothing has been rejected.</p>}
      {items && items.length > 0 && (
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#6B7280' }}>
              <th style={cell}>Received</th>
              <th style={cell}>Reason</th>
              <th style={cell}>Provider</th>
              <th style={cell}>Message id</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id} style={{ borderTop: '1px solid #E5E3DF' }}>
                <td style={cell}>{new Date(r.receivedAt).toLocaleString()}</td>
                <td style={cell}>{REASONS[r.reason] ?? r.reason}</td>
                <td style={cell}>{r.provider}</td>
                <td style={{ ...cell, wordBreak: 'break-all', fontFamily: 'monospace' }}>{r.providerMessageId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {next && (
        <p>
          <button style={{ ...button, opacity: busy ? 0.5 : 1 }} disabled={busy} onClick={() => void load(next)}>
            {busy ? 'Loading…' : 'Show older'}
          </button>
        </p>
      )}
    </div>
  );
}
