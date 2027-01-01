'use client';

import { Fragment, useEffect, useState } from 'react';
import { isSuperAdmin } from '@/lib/admin-fetch';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { errorText, useChange, whyOff } from '../credit-settings/shared';
import { Btn, Card, LabelledField, Note, PageHead, Pill, WlStyles, type Tone } from './ui';

type LinkedNumber = {
  id: string;
  orgId: string;
  orgName: string;
  linkedNumber: string | null;
  status: string;
  sentToday: number | null;
  breakerOpen: boolean | null;
  lastSeenAt: string | null;
  hasProxy: boolean;
  warmingUp: boolean;
};

const STATUS: Record<string, { text: string; tone: Tone }> = {
  active: { text: 'Connected', tone: 'good' },
  linking: { text: 'Waiting for the scan', tone: 'warn' },
  needs_relink: { text: 'Needs linking again', tone: 'bad' },
  logged_out: { text: 'Logged out', tone: 'idle' },
  paused: { text: 'Paused by staff', tone: 'warn' },
};

const BASE = '/admin/whatsapp-linked/numbers';
const HEADERS = ['Organisation', 'State', 'Sent today', 'Sending', 'Last seen', 'Proxy', ''];

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'Never');

type Ctx = {
  busy: boolean;
  ready: boolean;
  run: (method: string, path: string, body: Record<string, unknown>) => Promise<boolean>;
};

function Block(p: { title: string; hint: string; danger?: boolean; children: React.ReactNode }) {
  return (
    <div className={`wl-block${p.danger ? ' wl-block-danger' : ''}`}>
      <h3 className="wl-block-title">{p.title}</h3>
      <p className="wl-block-hint">{p.hint}</p>
      {p.children}
    </div>
  );
}

function SendingBlock({ number, ctx }: { number: LinkedNumber; ctx: Ctx }) {
  const paused = number.status === 'paused';
  const can = number.status === 'active' || paused;
  return (
    <Block
      title="Sending"
      hint={
        paused
          ? 'Sending is stopped. The link is kept, and held messages wait.'
          : 'Stops its sending at once and keeps the link.'
      }
    >
      <Btn
        variant="secondary"
        disabled={ctx.busy || !ctx.ready || !can}
        title={
          can ? whyOff({ busy: ctx.busy, ready: ctx.ready }) : 'Only a connected or paused number can be changed here.'
        }
        onClick={() => void ctx.run('POST', paused ? '/resume' : '/pause', {})}
      >
        {paused ? 'Resume sending' : 'Pause sending'}
      </Btn>
    </Block>
  );
}

function ProxyBlock({ number, ctx }: { number: LinkedNumber; ctx: Ctx }) {
  const [proxy, setProxy] = useState('');
  return (
    <Block
      title="Proxy"
      hint="An http:// or https:// address. It is used when the number next connects, so pause and resume to apply it now."
    >
      <div className="wl-inline">
        <input
          className="wl-input"
          aria-label="Proxy address"
          value={proxy}
          onChange={(e) => setProxy(e.target.value)}
          placeholder={number.hasProxy ? 'A proxy is set' : 'None: direct connection'}
        />
        <Btn
          disabled={ctx.busy || !ctx.ready || !proxy.trim()}
          onClick={() => void ctx.run('PUT', '/proxy', { proxy }).then((ok) => ok && setProxy(''))}
        >
          Set
        </Btn>
        {number.hasProxy && (
          <Btn
            variant="secondary"
            disabled={ctx.busy || !ctx.ready}
            onClick={() => void ctx.run('PUT', '/proxy', { proxy: null })}
          >
            Clear
          </Btn>
        )}
      </div>
    </Block>
  );
}

function UnlinkBlock({ ctx }: { ctx: Ctx }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Block danger title="Unlink" hint="Removes the link. The customer has to scan a new code to use the number again.">
      {confirming ? (
        <Btn
          variant="danger-solid"
          disabled={ctx.busy || !ctx.ready}
          onClick={() => void ctx.run('POST', '/unlink', {}).then(() => setConfirming(false))}
        >
          Yes, unlink this number
        </Btn>
      ) : (
        <Btn variant="danger" onClick={() => setConfirming(true)}>
          Unlink
        </Btn>
      )}
    </Block>
  );
}

function Actions({
  number,
  superAdmin,
  onDone,
}: {
  number: LinkedNumber;
  superAdmin: boolean;
  onDone: () => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const ctx: Ctx = {
    busy,
    ready: !!reason.trim(),
    run: (method, path, body) => send(method, `${BASE}/${number.id}${path}`, { reason, ...body }),
  };
  return (
    <div>
      <LabelledField label="Reason (kept in the audit log)" width={420}>
        <input className="wl-input" value={reason} onChange={(e) => setReason(e.target.value)} />
      </LabelledField>
      <div className="wl-blocks">
        <SendingBlock number={number} ctx={ctx} />
        {superAdmin && <ProxyBlock number={number} ctx={ctx} />}
        {superAdmin && <UnlinkBlock ctx={ctx} />}
      </div>
      <div style={{ marginTop: 10 }}>
        <Note message={message} />
      </div>
    </div>
  );
}

function StateCell({ number }: { number: LinkedNumber }) {
  const status = STATUS[number.status] ?? { text: number.status, tone: 'idle' as Tone };
  return (
    <td>
      <Pill tone={status.tone}>{status.text}</Pill>
      {number.warmingUp && <div className="wl-sub">New number, lower limit</div>}
    </td>
  );
}

function SendingCell({ open }: { open: boolean | null }) {
  if (open === null) return <td className="wl-sub">Unknown</td>;
  return <td>{open ? <Pill tone="bad">Stopped</Pill> : <Pill tone="good">Running</Pill>}</td>;
}

function Row({
  number,
  superAdmin,
  onDone,
}: {
  number: LinkedNumber;
  superAdmin: boolean;
  onDone: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Fragment>
      <tr className="wl-tr">
        <td>
          <strong>{number.orgName}</strong>
          <div className="wl-sub">{number.linkedNumber ?? 'Number shows once the phone is linked'}</div>
        </td>
        <StateCell number={number} />
        <td className="wl-num">{number.sentToday ?? 'Unknown'}</td>
        <SendingCell open={number.breakerOpen} />
        <td className="wl-sub" style={{ margin: 0 }}>
          {when(number.lastSeenAt)}
        </td>
        <td>{number.hasProxy ? <Pill tone="idle">In use</Pill> : <span className="wl-sub">None</span>}</td>
        <td style={{ textAlign: 'right' }}>
          <Btn variant="secondary" small onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Manage'}
          </Btn>
        </td>
      </tr>
      {open && (
        <tr>
          <td className="wl-panel" colSpan={HEADERS.length}>
            <Actions number={number} superAdmin={superAdmin} onDone={onDone} />
          </td>
        </tr>
      )}
    </Fragment>
  );
}

export default function WhatsappLinkPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const list = usePagedFetch<LinkedNumber>(BASE, 'items');
  useEffect(() => setSuperAdmin(isSuperAdmin()), []);
  const reload = async () => list.reload();

  return (
    <div className="wl-page">
      <WlStyles />
      <PageHead title="WhatsApp linked phones">
        Every phone a customer has linked to post to WhatsApp groups. Every action needs a reason and is recorded in the
        audit log.
        {!superAdmin && ' Support staff can pause and resume a number. Only a super admin can set a proxy or unlink.'}
      </PageHead>
      {list.error && <p className="wl-note wl-err">{errorText(list.error)}</p>}
      <Card>
        <table className="wl-table">
          <thead>
            <tr>
              {HEADERS.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.rows.map((n) => (
              <Row key={n.id} number={n} superAdmin={superAdmin} onDone={reload} />
            ))}
          </tbody>
        </table>
        {list.loading && <div className="wl-empty">Loading…</div>}
        {!list.loading && list.rows.length === 0 && <div className="wl-empty">No phone is linked yet.</div>}
      </Card>
      {list.hasMore && (
        <Btn variant="secondary" disabled={list.loadingMore} onClick={() => void list.loadMore()}>
          {list.loadingMore ? 'Loading…' : 'Show more'}
        </Btn>
      )}
    </div>
  );
}
