'use client';

import { useEffect, useState } from 'react';
import { allAudiences } from '../lib/all-audiences';
import {
  bringBotApi,
  type BotInspection,
  type BringChat,
  type BringOutcome,
  type ChatCheck,
} from '../lib/bring-bot-api';
import { MAX_CHANNELS, parseChatLines } from '../lib/parse-chat-lines';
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

  async function lookUp() {
    setBusy(true);
    setError('');
    try {
      setBot(await bringBotApi.inspect(token.trim()));
      setSure(false);
    } catch (err) {
      setError(messageOf(err));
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
  const [text, setText] = useState('');
  const [env, setEnv] = useState<'live' | 'test'>('live');
  const [audience, setAudience] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [results, setResults] = useState<ChatCheck[] | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    allAudiences()
      .then((list) => setNames(list.map((a) => a.name)))
      .catch(() => undefined);
  }, []);

  async function check() {
    const { chats, problems } = parseChatLines(text);
    const wrong =
      problems.slice(0, 3).join(' ') ||
      (chats.length === 0 && 'Add at least one chat ID.') ||
      (chats.length > MAX_CHANNELS && `Add up to ${MAX_CHANNELS} channels at a time.`) ||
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
    <div className="space-y-3">
      <label className="block text-sm">
        <span style={muted}>Chat IDs</span>
        <textarea className="field" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="text-xs" style={muted}>
        One per line, up to {MAX_CHANNELS}. Add a name after a comma if you want one, like -1001234567890, Validators.
        The bot must already be an administrator in each channel.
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
          <input
            className="field"
            list="bring-audiences"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
          />
          <datalist id="bring-audiences">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      </div>
      {error && <Problem text={error} />}
      <button type="button" className={primary} disabled={busy} onClick={check}>
        {busy ? 'Checking…' : 'Check these channels'}
      </button>
      {results && plan && (
        <>
          <ul className="space-y-1.5">
            {results.map((r) => (
              <li key={r.chatId} className="text-sm flex gap-2">
                <span aria-hidden style={{ color: r.ok ? 'var(--color-success, #059669)' : 'var(--color-error)' }}>
                  {r.ok ? '✓' : '✕'}
                </span>
                <span>
                  <span className="font-medium">{r.name}</span> <span style={muted}>{r.ok ? 'Ready' : r.reason}</span>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className={primary} disabled={plan.ready === 0} onClick={() => onReady(plan, results)}>
            Continue
          </button>
        </>
      )}
    </div>
  );
}

export function StepConfirm({
  token,
  plan,
  results,
  onDone,
}: {
  token: string;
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
        {plan.ready} {plan.ready === 1 ? 'channel' : 'channels'} will be added
        {plan.audience ? ` for ${plan.audience}` : ''}. {skipped > 0 ? `${skipped} will be left out.` : ''} The bot
        starts delivering its messages to ChannelOps now.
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
            <span className="font-medium">{r.name}</span>{' '}
            <span style={muted}>{r.ok ? (r.note ?? 'Added') : r.reason}</span>
          </li>
        ))}
      </ul>
      <button type="button" className={primary} onClick={onClose}>
        Done
      </button>
    </div>
  );
}
