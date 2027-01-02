'use client';

import { useCallback, useEffect, useState } from 'react';
import { whatsappLinked, type LinkedNumber, type LinkedStatus } from '@/lib/whatsapp-linked-api';
import { useRefreshWhile } from '@/lib/use-refresh-while';
import { useOrgRole } from '@/lib/use-org-role';
import LinkFlow from './link-flow';

type Flow = { startAt: 'notice' | 'groups'; connectionId?: string } | null;

const DOT: Record<string, string> = {
  active: 'var(--color-success)',
  linking: 'var(--color-warning)',
  needs_relink: 'var(--color-error)',
  logged_out: 'var(--color-text-disabled)',
  paused: 'var(--color-warning)',
};

function Usage({ id, active }: { id: string; active: boolean }) {
  const [status, setStatus] = useState<LinkedStatus | null>(null);
  useEffect(() => {
    if (!active) return;
    whatsappLinked
      .status(id)
      .then(setStatus)
      .catch(() => undefined);
  }, [id, active]);
  if (!status) return null;
  return (
    <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
      {status.pausedAfterErrors
        ? 'Paused for a while after errors. It will try again on its own.'
        : `${status.sentToday} of ${status.dailyLimit} messages sent today`}
    </p>
  );
}

type RowProps = { n: LinkedNumber; onFlow: (f: Flow) => void; onChanged: () => void };

function NumberRow({ n, onFlow, onChanged }: RowProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const needsLink = n.status === 'needs_relink' || n.status === 'logged_out';

  async function unlink() {
    setBusy(true);
    try {
      await whatsappLinked.unlink(n.id);
      onChanged();
    } catch {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">{n.name}</p>
        <p className="text-xs flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
          <span
            aria-hidden
            className="w-2 h-2 rounded-full"
            style={{ background: DOT[n.status] ?? 'var(--color-text-disabled)' }}
          />
          {n.statusText}
        </p>
        <Usage id={n.id} active={n.status === 'active'} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {n.status === 'active' && (
          <button
            type="button"
            onClick={() => onFlow({ startAt: 'groups', connectionId: n.id })}
            className="px-3 py-1.5 rounded-lg text-xs border border-slate-300 hover:bg-slate-100 transition-colors"
          >
            Add groups
          </button>
        )}
        {needsLink && (
          <button
            type="button"
            onClick={() => onFlow({ startAt: 'notice', connectionId: n.id })}
            className="primary-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-white"
          >
            Link again
          </button>
        )}
        {confirming ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={unlink}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white"
              style={{ background: 'var(--color-error)' }}
            >
              {busy ? 'Unlinking…' : 'Yes, unlink'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="px-2 py-1.5 text-xs">
              Keep
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="px-3 py-1.5 rounded-lg text-xs border border-slate-300 hover:bg-slate-100 transition-colors"
          >
            Unlink
          </button>
        )}
      </div>
    </li>
  );
}

/** The linked-phone WhatsApp card. It shows nothing until staff have switched the method on for the organisation. */
export default function LinkedPhoneCard() {
  const orgRole = useOrgRole();
  const canManage = orgRole === 'org_owner' || orgRole === 'org_admin';
  const [available, setAvailable] = useState<{ noticeVersion: string } | null>(null);
  const [numbers, setNumbers] = useState<LinkedNumber[]>([]);
  const [flow, setFlow] = useState<Flow>(null);

  const refresh = useCallback(async () => {
    const res = await whatsappLinked.numbers();
    setNumbers(res.numbers);
  }, []);

  useEffect(() => {
    whatsappLinked
      .availability()
      .then((a) => {
        if (a.available) {
          setAvailable({ noticeVersion: a.noticeVersion });
          return refresh();
        }
      })
      .catch(() => undefined);
  }, [refresh]);
  useRefreshWhile(available !== null && numbers.some((n) => n.status === 'linking'), refresh, 3000);

  if (!available) return null;
  return (
    <div className="rounded-xl p-5" style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold mb-0.5">WhatsApp groups from a linked phone</p>
          <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
            Post to your WhatsApp groups from a spare phone, with no Meta approval. WhatsApp may restrict the number.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setFlow({ startAt: 'notice' })}
            className="shrink-0 primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
          >
            Link a phone
          </button>
        )}
      </div>
      {numbers.length > 0 && (
        <ul className="mt-3 divide-y" style={{ borderTop: '1px solid var(--color-border)' }}>
          {numbers.map((n) => (
            <NumberRow key={n.id} n={n} onFlow={canManage ? setFlow : () => undefined} onChanged={() => refresh()} />
          ))}
        </ul>
      )}
      {flow && (
        <LinkFlow
          noticeVersion={available.noticeVersion}
          {...flow}
          onClose={() => setFlow(null)}
          onChanged={() => {
            refresh().catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}
