'use client';

import { useCallback, useEffect, useState } from 'react';
import { managedBots, type ManagedBotRequest } from '../lib/api';

type Platform = 'telegram' | 'slack';

const WORDS = {
  telegram: { thing: 'Telegram bot', short: 'bot', ready: 'Open "Add a Telegram group" to put it in your groups.' },
  slack: { thing: 'Slack app', short: 'app', ready: 'Find it under "Your Slack apps" and choose "Install in Slack".' },
} as const;

const STATUS = {
  pending: {
    label: 'We are on it',
    color: 'var(--color-warning-text, #92400E)',
    bg: 'var(--color-warning-light)',
  },
  fulfilled: { label: 'Ready', color: 'var(--color-success-text, #166534)', bg: 'var(--color-success-light)' },
  rejected: { label: 'Not possible', color: 'var(--color-error)', bg: 'var(--color-error-light)' },
} as const;

const muted = { color: 'var(--color-text-secondary)' } as const;
const field = 'w-full rounded-lg px-3 py-2 text-sm';
const fieldStyle = { border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' } as const;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

function Pill({ status }: { status: keyof typeof STATUS }) {
  const s = STATUS[status];
  return (
    <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ color: s.color, background: s.bg }}>
      {s.label}
    </span>
  );
}

function RequestCard({ request, onCancel }: { request: ManagedBotRequest; onCancel: (id: string) => void }) {
  const words = WORDS[request.platform];
  const status = request.status as keyof typeof STATUS;
  return (
    <li
      className="rounded-xl p-4 flex items-start justify-between gap-4"
      style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold truncate">{request.botDisplayName}</p>
        <p className="text-xs mt-0.5" style={muted}>
          {request.botUsername ? `@${request.botUsername} · ` : ''}
          {status === 'pending' && 'Our team is setting this up. We will email you when it is ready.'}
          {status === 'fulfilled' && words.ready}
          {status === 'rejected' && 'We could not set this up.'}
        </p>
        {request.adminNotes && (
          <p className="text-xs mt-1" style={muted}>
            Note from our team: {request.adminNotes}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <Pill status={status} />
        {request.status === 'pending' && (
          <button type="button" className="text-xs underline" style={muted} onClick={() => onCancel(request.id)}>
            Cancel request
          </button>
        )}
      </div>
    </li>
  );
}

function RequestForm({ platform, onSent, onClose }: { platform: Platform; onSent: () => void; onClose: () => void }) {
  const words = WORDS[platform];
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    if (busy) return;
    if (name.trim().length < 2) return setError(`Enter the name partners should see for the ${words.short}.`);
    if (platform === 'telegram' && !username.trim()) return setError('Enter the username you would like.');
    setBusy(true);
    setError('');
    try {
      await managedBots.submitRequest({
        platform,
        botDisplayName: name.trim(),
        ...(platform === 'telegram' && { botUsername: username.trim().replace(/^@/, '') }),
        notes: notes.trim(),
      });
      onSent();
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy(false);
  }

  return (
    <div
      className="rounded-xl p-5 space-y-3"
      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
    >
      <p className="text-sm font-semibold">Ask us to make a {words.thing}</p>
      <label className="block text-sm">
        <span style={muted}>Name partners see</span>
        <input
          className={field}
          style={fieldStyle}
          value={name}
          maxLength={64}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {platform === 'telegram' && (
        <label className="block text-sm">
          <span style={muted}>Username you would like (ends in &quot;bot&quot;)</span>
          <input
            className={field}
            style={fieldStyle}
            value={username}
            maxLength={32}
            placeholder="acme_news_bot"
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
      )}
      <label className="block text-sm">
        <span style={muted}>Anything else we should know (optional)</span>
        <textarea
          className={field}
          style={fieldStyle}
          rows={2}
          value={notes}
          maxLength={500}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={busy}
          className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
        >
          Send request
        </button>
        <button type="button" className="text-sm underline" style={muted} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** "We will make it for you": the customer asks, our team finishes it. Several requests can be open at once. */
export default function AskUs({ platform, onChanged }: { platform: Platform; onChanged?: () => void }) {
  const words = WORDS[platform];
  const [requests, setRequests] = useState<ManagedBotRequest[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    managedBots
      .myRequests()
      .then((r) => {
        setError('');
        setRequests(r.requests.filter((x) => x.platform === platform && x.status !== 'cancelled'));
      })
      .catch(() => setError('We could not load your requests. Refresh the page to try again.'));
  }, [platform]);
  useEffect(load, [load]);

  async function cancel(id: string) {
    setError('');
    try {
      await managedBots.cancelRequest(id);
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {requests.length > 0 && (
        <ul className="space-y-2">
          {requests.map((r) => (
            <RequestCard key={r.id} request={r} onCancel={cancel} />
          ))}
        </ul>
      )}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {open ? (
        <RequestForm
          platform={platform}
          onClose={() => setOpen(false)}
          onSent={() => {
            setOpen(false);
            load();
            onChanged?.();
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full rounded-xl p-4 text-left transition-colors hover:bg-[var(--color-surface-subtle)]"
          style={{ border: '1px dashed var(--color-border-strong)' }}
        >
          <span className="block text-sm font-semibold">Want us to make a {words.thing} for you?</span>
          <span className="block text-xs mt-0.5" style={muted}>
            Tell us the name and we will set it up and email you when it is ready.
          </span>
        </button>
      )}
    </div>
  );
}
