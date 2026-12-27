'use client';

import { useCallback, useEffect, useState } from 'react';
import { inboundEmail, type DnsRecord, type ReplyDomain, type ReplyStatus } from '../../../../lib/api';

const BTN = (primary = false): React.CSSProperties => ({
  padding: '7px 14px',
  fontSize: 13,
  fontWeight: 600,
  borderRadius: 6,
  border: primary ? 'none' : '1px solid var(--color-border)',
  background: primary ? 'var(--color-brand)' : 'transparent',
  color: primary ? '#fff' : 'var(--color-text)',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
});

const MODE_TEXT: Record<ReplyDomain['mode'], { label: string; tone: string; background: string }> = {
  own: { label: 'On your own address', tone: 'var(--color-success)', background: 'var(--color-success-light)' },
  shared: { label: 'On our address', tone: 'var(--color-info)', background: 'var(--color-info-light)' },
  off: { label: 'Off', tone: 'var(--color-text-muted)', background: 'var(--color-surface-subtle)' },
};

function Badge({ mode }: { mode: ReplyDomain['mode'] }) {
  const { label, tone, background } = MODE_TEXT[mode];
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4, color: tone, background }}>
      {label}
    </span>
  );
}

function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'No reply yet';
}

function RecordsTable({ records }: { records: DnsRecord[] }) {
  const th: React.CSSProperties = { textAlign: 'left', padding: '4px 8px', color: 'var(--color-text-muted)' };
  const td: React.CSSProperties = { padding: '6px 8px', wordBreak: 'break-all', verticalAlign: 'top' };
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}>Type</th>
            <th style={th}>Name</th>
            <th style={th}>Value</th>
            <th style={th}>Priority</th>
            <th style={th}>Found</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={`${r.type}-${r.name}-${r.value}`} style={{ borderTop: '1px solid var(--color-border)' }}>
              <td style={td}>{r.type}</td>
              <td style={td}>{r.name}</td>
              <td style={td}>{r.value}</td>
              <td style={td}>{r.priority ?? ''}</td>
              <td style={{ ...td, color: r.status === 'verified' ? 'var(--color-success)' : 'var(--color-warning)' }}>
                {r.status === 'verified' ? 'Yes' : 'Not yet'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OwnAddress({ domain, onChanged }: { domain: ReplyDomain; onChanged: () => Promise<void> }) {
  const [records, setRecords] = useState<DnsRecord[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const started = domain.replySubdomain !== null;
  const waiting = started && domain.receivingStatus !== 'verified';

  const run = async (work: () => Promise<{ status: string; records: DnsRecord[] }>, done: string) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await work();
      setRecords(result.records);
      setMessage(result.status === 'verified' ? 'Replies now come to your own address.' : done);
      await onChanged();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
    setBusy(false);
  };

  useEffect(() => {
    if (waiting)
      void inboundEmail.records(domain.id).then(
        (r) => setRecords(r.records),
        () => setMessage('The records could not be loaded. Press Check again to try once more.'),
      );
  }, [waiting, domain.id]);

  if (domain.mode === 'own' && !message) return null;
  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      {!started && (
        <div>
          <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Want replies to come to <strong>replies.{domain.domain}</strong> instead? Your partners then see your own
            domain, and you add one record at your domain host.
          </p>
          <button
            style={BTN()}
            disabled={busy}
            onClick={() =>
              void run(() => inboundEmail.setUp(domain.id), 'Add the records in the table, then check again.')
            }
          >
            {busy ? 'Setting up…' : 'Use your own address'}
          </button>
        </div>
      )}
      {waiting && (
        <div style={{ display: 'grid', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Add these records at your domain host for <strong>replies.{domain.domain}</strong>. Until they are found,
            replies keep coming to our address.
          </p>
          {records && <RecordsTable records={records} />}
          <div>
            <button
              style={BTN(true)}
              disabled={busy}
              onClick={() =>
                void run(() => inboundEmail.check(domain.id), 'Not found yet. It can take a while to spread.')
              }
            >
              {busy ? 'Checking…' : 'Check again'}
            </button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
          {message}
        </p>
      )}
    </div>
  );
}

function DomainCard({ domain, onChanged }: { domain: ReplyDomain; onChanged: () => Promise<void> }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{domain.domain}</h2>
        <Badge mode={domain.mode} />
      </div>
      <dl
        style={{
          margin: '10px 0 0',
          display: 'grid',
          gridTemplateColumns: 'max-content 1fr',
          gap: '4px 16px',
          fontSize: 13,
        }}
      >
        <dt style={{ color: 'var(--color-text-muted)' }}>Replies come to</dt>
        <dd style={{ margin: 0 }}>{domain.replyDomain ? `…@${domain.replyDomain}` : 'Nowhere: replies are off'}</dd>
        {domain.mode === 'own' && (
          <>
            <dt style={{ color: 'var(--color-text-muted)' }}>Last reply</dt>
            <dd style={{ margin: 0 }}>{when(domain.lastReplyAt)}</dd>
          </>
        )}
      </dl>
      <OwnAddress domain={domain} onChanged={onChanged} />
    </div>
  );
}

export default function InboundEmailPage() {
  const [status, setStatus] = useState<ReplyStatus | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setStatus(await inboundEmail.status());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this page.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 4px' }}>Email replies</h1>
      <p style={{ margin: '0 0 20px', fontSize: 14, color: 'var(--color-text-secondary)' }}>
        When a partner answers one of your emails, the answer shows up under Replies. This is where those answers come
        to.
      </p>
      {error && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: 14 }}>
          {error}
        </p>
      )}
      {status && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Our address</h2>
              <Badge mode={status.sharedDomain ? 'shared' : 'off'} />
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {status.sharedDomain
                ? `Replies come to …@${status.sharedDomain}. Last reply: ${when(status.sharedLastReplyAt)}.`
                : 'Replies are not switched on for this server yet, so emails go out without a reply address.'}
            </p>
          </div>
          {status.domains.length === 0 ? (
            <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
              You have no sending domains yet. Add one under Email domains to choose where its replies come to.
            </p>
          ) : (
            status.domains.map((d) => <DomainCard key={d.id} domain={d} onChanged={load} />)
          )}
        </div>
      )}
    </div>
  );
}
