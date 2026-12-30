'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { button, card, errorText, input, NEEDS_REASON, Result, useChange } from '../credit-settings/shared';

type Row = {
  orgId: string;
  name: string;
  sends: number;
  bounceRate: number;
  complaintRate: number;
  pausedAt: string | null;
  pausedReason: string | null;
  openAlerts: { level: string; kind: string; rate: number }[];
};
type Overview = { windowDays: number; openAlertCount: number; organisationCount?: number; organisations: Row[] };

const cell = { padding: '8px 10px', borderBottom: '1px solid #E5E3DF', fontSize: 13, textAlign: 'left' } as const;

function RowActions({ row, onDone }: { row: Row; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const paused = row.pausedAt !== null;
  return (
    <div>
      <input
        style={{ ...input, width: 160, marginRight: 6 }}
        placeholder="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        style={{ ...button, opacity: busy || !reason.trim() ? 0.5 : 1 }}
        disabled={busy || !reason.trim()}
        title={busy || !reason.trim() ? NEEDS_REASON : undefined}
        onClick={() => void send('POST', `/admin/orgs/${row.orgId}/email-${paused ? 'resume' : 'pause'}`, { reason })}
      >
        {paused ? 'Resume email' : 'Pause email'}
      </button>
      <Result message={message} />
    </div>
  );
}

export default function DeliverabilityPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await adminFetch<Overview>('/admin/deliverability'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Email deliverability</h1>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#6B7280' }}>
        How each organisation&apos;s email is doing over the last {data?.windowDays ?? 7} days. A high share of bounces
        or spam reports puts every sender&apos;s mail at risk, so email is paused at the pause rates. Paused mail is
        held and goes out when email is resumed.
      </p>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      {data && data.organisationCount !== undefined && data.organisationCount > data.organisations.length && (
        <p style={{ margin: '0 0 1rem', fontSize: 13, color: '#6B7280' }}>
          Showing the {data.organisations.length} organisations that need the most attention, out of{' '}
          {data.organisationCount} that sent email.
        </p>
      )}
      {data && (
        <div style={card}>
          {data.organisations.length === 0 ? (
            <p style={{ fontSize: 13, color: '#6B7280', margin: 0 }}>No organisation has sent email in this time.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {['Organisation', 'Emails sent', 'Bounced', 'Spam reports', 'Status', ''].map((h) => (
                    <th key={h} style={{ ...cell, fontWeight: 700 }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.organisations.map((r) => (
                  <tr key={r.orgId}>
                    <td style={cell}>{r.name}</td>
                    <td style={cell}>{r.sends}</td>
                    <td style={cell}>{r.bounceRate}%</td>
                    <td style={cell}>{r.complaintRate}%</td>
                    <td style={cell}>
                      {r.pausedAt ? (
                        <span style={{ color: '#B91C1C' }}>Paused. {r.pausedReason}</span>
                      ) : r.openAlerts.length > 0 ? (
                        <span style={{ color: '#B45309' }}>
                          {r.openAlerts
                            .map((a) => `${a.level === 'pause' ? 'Over the pause rate' : 'Warning'}: ${a.kind}`)
                            .join(', ')}
                        </span>
                      ) : (
                        'Fine'
                      )}
                    </td>
                    <td style={cell}>
                      <RowActions row={r} onDone={load} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
