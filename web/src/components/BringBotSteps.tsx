'use client';

import { useEffect, useRef, useState } from 'react';
import { allAudiences } from '../lib/all-audiences';
import {
  bringBotApi,
  type BotInspection,
  type BringChat,
  type BringOutcome,
  type ChatCheck,
} from '../lib/bring-bot-api';
import { chatsOf, emptyRow, isChatId, type ChannelRow } from '../lib/parse-chat-lines';
import ChannelRows from './ChannelRows';
import { activeSpaceId } from '../lib/recent-spaces';

const muted = { color: 'var(--color-text-secondary)' } as const;
const primary = 'primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50';
const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

export type Plan = { chats: BringChat[]; env: 'live' | 'test'; audience: string; ready: number };

function Problem({ text }: { text: string }) {
  return (
    <p className="text-sm text-red-600" role="alert">
      {text}
    </p>
  );
}

function deliveryNote(bot: BotInspection): string {
  const { state, host } = bot.webhook;
  if (state === 'elsewhere') {
    return `This bot's messages are being delivered to ${host} right now. Moving it here sends them to ChannelOps instead, and that system stops receiving them.`;
  }
  if (state === 'here') return 'This bot already delivers its messages to ChannelOps.';
  return 'This bot has no delivery address set. If another system reads its messages, it will stop seeing them once the bot is here.';
}

function BotCard({ bot }: { bot: BotInspection }) {
  return (
    <div
      className="rounded-lg p-3 text-sm space-y-1"
      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
    >
      <p className="font-semibold">@{bot.botUsername}</p>
      <p style={muted}>{bot.botName}</p>
      {bot.alreadyConnected && <p style={muted}>You already have this bot here. Its channels stay as they are.</p>}
      <p>{deliveryNote(bot)}</p>
      {bot.webhook.lastError && <p style={muted}>Telegram last reported: {bot.webhook.lastError}</p>}
    </div>
  );
}

export function StepBot({ onFound }: { onFound: (token: string, bot: BotInspection) => void }) {
  const [token, setToken] = useState('');
  const [bot, setBot] = useState<BotInspection | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const current = useRef(token.trim());

  async function lookUp() {
    setBusy(true);
    setError('');
    const asked = token.trim();
    try {
      const found = await bringBotApi.inspect(asked);
      if (current.current === asked) {
        setBot(found);
        setSure(false);
      }
    } catch (err) {
      if (current.current === asked) setError(messageOf(err));
    }
    setBusy(false);
  }

  const elsewhere = bot?.webhook.state === 'elsewhere';
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span style={muted}>Bot token</span>
        <input
          className="field"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => {
            setToken(e.target.value);
            current.current = e.target.value.trim();
            setBot(null);
          }}
        />
      </label>
      <p className="text-xs" style={muted}>
        The token from BotFather. It is stored encrypted and is not shown again.
      </p>
      {error && <Problem text={error} />}
      {!bot && (
        <button type="button" className={primary} disabled={busy || !token.trim()} onClick={lookUp}>
          {busy ? 'Looking…' : 'Look up the bot'}
        </button>
      )}
      {bot && (
        <>
          <BotCard bot={bot} />
          {elsewhere && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              <span>I understand, and that system does not need this bot&apos;s messages.</span>
            </label>
          )}
          <button
            type="button"
            className={primary}
            disabled={elsewhere && !sure}
            onClick={() => onFound(token.trim(), bot)}
          >
            Continue
          </button>
        </>
      )}
    </div>
  );
}

export function StepChannels({
  token,
  onReady,
}: {
  token: string;
  onReady: (plan: Plan, results: ChatCheck[]) => void;
}) {
  const [rows, setRows] = useState<ChannelRow[]>([emptyRow(1)]);
  const [env, setEnv] = useState<'live' | 'test'>('live');
  const [audience, setAudience] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [results, setResults] = useState<ChatCheck[] | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lookups, setLookups] = useState<Record<string, ChatCheck>>({});
  const [looking, setLooking] = useState<string[]>([]);

  useEffect(() => {
    allAudiences()
      .then((list) => setNames(list.map((a) => a.name)))
      .catch(() => undefined);
  }, []);

  function changed(next: ChannelRow[], note = '') {
    setRows(next);
    setResults(null);
    setPlan(null);
    setError(note);
  }

  async function lookUpNames(items: { key: number; chatId: string }[]) {
    const fresh = [...new Set(items.map((i) => i.chatId.trim()))].filter(
      (id) => isChatId(id) && !lookups[id]?.ok && !looking.includes(id),
    );
    if (fresh.length === 0) return;
    setLooking((now) => [...now, ...fresh]);
    try {
      const { results: found } = await bringBotApi.check(
        token,
        fresh.map((chatId) => ({ chatId })),
      );
      setLookups((now) => ({ ...now, ...Object.fromEntries(found.map((r) => [r.chatId, r])) }));
      setRows((now) => now.map((r) => nameFrom(r, found)));
    } catch {
      /* the name can be typed, and Check says what is wrong */
    }
    setLooking((now) => now.filter((id) => !fresh.includes(id)));
  }

  async function check() {
    const { chats, problems } = chatsOf(rows);
    const wrong =
      problems.slice(0, 3).join(' ') ||
      (chats.length === 0 && 'Add at least one chat ID.') ||
      (env === 'live' && !audience.trim() && 'Choose an audience for these channels.');
    if (wrong) return setError(wrong);
    setBusy(true);
    setError('');
    try {
      const { results: found } = await bringBotApi.check(token, chats);
      setResults(found);
      setPlan({ chats, env, audience: audience.trim(), ready: found.filter((r) => r.ok).length });
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <ChannelRows
        rows={rows}
        results={results}
        lookups={lookups}
        looking={looking}
        onChange={changed}
        onLookup={lookUpNames}
      />
      <p className="text-xs" style={muted}>
        The bot must already be an administrator in each channel. Paste a list of IDs, one per line, into the first box
        to fill the rows.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span style={muted}>These channels are</span>
          <select className="field" value={env} onChange={(e) => setEnv(e.target.value as 'live' | 'test')}>
            <option value="live">Live</option>
            <option value="test">Test</option>
          </select>
        </label>
        <label className="block text-sm">
          <span style={muted}>Audience for these channels</span>
          <input className="field" value={audience} onChange={(e) => setAudience(e.target.value)} />
        </label>
      </div>
      <AudienceChoices names={names} value={audience} onPick={setAudience} />
      {error && <Problem text={error} />}
      <div className="flex items-center gap-3">
        <button type="button" className={primary} disabled={busy} onClick={check}>
          {busy ? 'Checking…' : 'Check these channels'}
        </button>
        {plan && results && (
          <button type="button" className={primary} disabled={plan.ready === 0} onClick={() => onReady(plan, results)}>
            Continue
          </button>
        )}
      </div>
    </div>
  );
}

export function StepConfirm({
  token,
  botUsername,
  plan,
  results,
  onDone,
}: {
  token: string;
  botUsername: string;
  plan: Plan;
  results: ChatCheck[];
  onDone: (outcome: BringOutcome) => void;
}) {
  const [test, setTest] = useState(false);
  const [text, setText] = useState('Test message, please ignore.');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const skipped = results.length - plan.ready;

  async function move() {
    setBusy(true);
    setError('');
    const spaceId = activeSpaceId();
    try {
      onDone(
        await bringBotApi.commit({
          botToken: token,
          chats: plan.chats,
          env: plan.env,
          ...(plan.audience && { audience: plan.audience }),
          ...(spaceId && { spaceId }),
          ...(test && text.trim() && { testText: text.trim() }),
        }),
      );
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm">
        Move <span className="font-semibold">@{botUsername}</span> here. {plan.ready}{' '}
        {plan.ready === 1 ? 'channel' : 'channels'} will be added{plan.audience ? ` for ${plan.audience}` : ''}.{' '}
        {skipped > 0 ? `${skipped} will be left out. ` : ''}The bot starts delivering its messages to ChannelOps now.
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)} />
        <span>Send a test message to each channel</span>
      </label>
      {test && (
        <label className="block text-sm">
          <span style={muted}>Test message</span>
          <textarea className="field" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      )}
      {error && <Problem text={error} />}
      <button type="button" className={primary} disabled={busy} onClick={move}>
        {busy ? 'Moving…' : 'Move this bot here'}
      </button>
    </div>
  );
}

export function Outcome({ outcome, onClose }: { outcome: BringOutcome; onClose: () => void }) {
  const added = outcome.results.filter((r) => r.ok).length;
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">
        Moved @{outcome.botUsername}. {added} of {outcome.results.length} channels added.
      </p>
      <ul className="space-y-1.5">
        {outcome.results.map((r) => (
          <li key={r.chatId} className="text-sm">
            <span className="font-medium">{r.name || r.chatId}</span>
            <span style={muted}>
              <span aria-hidden> · </span>
              {r.ok ? (r.note ?? 'Added') : r.reason}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className={primary} onClick={onClose}>
        Done
      </button>
    </div>
  );
}

function AudienceChoices({ names, value, onPick }: { names: string[]; value: string; onPick: (name: string) => void }) {
  if (names.length === 0) return null;
  const typed = value.trim().toLowerCase();
  const isNew = typed !== '' && !names.some((n) => n.toLowerCase() === typed);
  return (
    <div className="space-y-1.5">
      <p className="text-xs" style={muted}>
        {isNew
          ? `“${value.trim()}” is a new audience and will be created.`
          : 'Pick an existing audience, or type a new name.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {names.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n.toLowerCase() === typed}
            className="rounded-full border px-3 py-1 text-xs"
            style={{
              borderColor: n.toLowerCase() === typed ? 'var(--primary)' : 'var(--border)',
              background: n.toLowerCase() === typed ? 'var(--accent)' : 'transparent',
            }}
            onClick={() => onPick(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

function nameFrom(row: ChannelRow, found: ChatCheck[]): ChannelRow {
  const hit = found.find((r) => r.chatId === row.chatId.trim());
  if (!hit || !hit.ok || !hit.name || row.name.trim()) return row;
  return { ...row, name: hit.name, auto: true };
}
