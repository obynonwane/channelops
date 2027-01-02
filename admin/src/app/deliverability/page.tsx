'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Btn, Card, EmptyState, Note, PageHead, Pill, Table, TextBox } from '@/components/ui';
import { errorText, useChange, whyOff } from '../credit-settings/shared';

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

function RowActions({ row, onDone }: { row: Row; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone, () => setReason(''));
  const paused = row.pausedAt !== null;
  const ready = !!reason.trim();
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <TextBox
        aria-label={`Reason for ${row.name}`}
        style={{ width: 170 }}
        placeholder="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Btn
        small
        variant={paused ? 'primary' : 'danger'}
        disabled={busy || !ready}
        title={whyOff({ busy, ready })}
        onClick={() => void send('POST', `/admin/orgs/${row.orgId}/email-${paused ? 'resume' : 'pause'}`, { reason })}
      >
        {paused ? 'Resume email' : 'Pause email'}
      </Btn>
      <Note message={message} />
    </div>
  );
}

function StatusCell({ row }: { row: Row }) {
  if (row.pausedAt) return <Pill tone="bad">{`Paused. ${row.pausedReason ?? ''}`.trim()}</Pill>;
  if (row.openAlerts.length > 0) {
    const text = row.openAlerts
      .map((a) => `${a.level === 'pause' ? 'Over the pause rate' : 'Warning'}: ${a.kind}`)
      .join(', ');
    return <Pill tone="warn">{text}</Pill>;
  }
  return <Pill tone="good">Fine</Pill>;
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

  const shown = data?.organisations.length ?? 0;
  const partial = data?.organisationCount !== undefined && data.organisationCount > shown;
  return (
    <div className="ui-page">
      <PageHead title="Email deliverability">
        How each organisation&apos;s email is doing over the last {data?.windowDays ?? 7} days. A high share of bounces
        or spam reports puts every sender&apos;s mail at risk, so email is paused at the pause rates. Paused mail is
        held and goes out when email is resumed.
      </PageHead>
      <Note message={error ? { ok: false, text: error } : null} />
      {data && partial && (
        <p className="ui-sub" style={{ margin: '0 0 12px' }}>
          Showing the {shown} organisations that need the most attention, out of {data.organisationCount} that sent
          email.
        </p>
      )}
      {data && (
        <Card>
          {shown === 0 ? (
            <EmptyState title="No email sent">No organisation has sent email in this time.</EmptyState>
          ) : (
            <Table headers={['Organisation', 'Emails sent', 'Bounced', 'Spam reports', 'Status', 'Action']}>
              {data.organisations.map((r) => (
                <tr key={r.orgId} className="ui-tr">
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td className="ui-num">{r.sends}</td>
                  <td className="ui-num">{r.bounceRate}%</td>
                  <td className="ui-num">{r.complaintRate}%</td>
                  <td>
                    <StatusCell row={r} />
                  </td>
                  <td>
                    <RowActions row={r} onDone={load} />
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
    </div>
  );
}
