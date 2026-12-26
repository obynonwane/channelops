'use client';

import { useSlackApps, useTelegramBots } from '../lib/use-telegram-bots';
import type { BotConnection } from '../lib/connections-api';

export type Via = Record<string, string>;

const DEFAULT = '';

function Choice({
  platform,
  label,
  fallback,
  note,
  options,
  value,
  onChange,
  divided,
}: {
  platform: 'telegram' | 'slack';
  label: string;
  fallback: string;
  note: string;
  options: BotConnection[];
  value: Via;
  onChange: (next: Via) => void;
  divided: boolean;
}) {
  const id = `send-through-${platform}`;
  function choose(picked: string) {
    const { [platform]: _dropped, ...rest } = value;
    onChange(picked === DEFAULT ? rest : { ...rest, [platform]: picked });
  }
  return (
    <div
      style={
        divided ? { borderTop: '1px solid var(--color-border)', marginTop: 16, paddingTop: 14 } : { marginBottom: 20 }
      }
    >
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
      >
        <label style={{ fontSize: 13, fontWeight: 600 }} htmlFor={id}>
          {label}
        </label>
        <select
          id={id}
          value={value[platform] ?? DEFAULT}
          onChange={(e) => choose(e.target.value)}
          className="rounded-lg px-3 py-2 text-sm"
          style={{ border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' }}
        >
          <option value={DEFAULT}>{fallback}</option>
          {options.map((b) => (
            <option key={b.id} value={b.id}>
              {b.look.displayName || b.name}
            </option>
          ))}
        </select>
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>{note}</p>
    </div>
  );
}

/**
 * Which Telegram bot, and which of the customer's own Slack apps, sends. Shown only when there is something to choose.
 * The server checks the bot or app is in each group or channel before anything is sent and says where it is not.
 */
export default function SendThrough({
  value,
  onChange,
  divided = false,
}: {
  value: Via;
  onChange: (next: Via) => void;
  divided?: boolean;
}) {
  const bots = useTelegramBots();
  const apps = useSlackApps();
  return (
    <>
      {bots.length >= 2 && (
        <Choice
          platform="telegram"
          label="Send Telegram messages through"
          fallback="Each group's own bot"
          note="We check it is in every group first, and tell you which it is not in."
          options={bots}
          value={value}
          onChange={onChange}
          divided={divided}
        />
      )}
      {apps.length >= 1 && (
        <Choice
          platform="slack"
          label="Send Slack messages through"
          fallback="Each channel's own app"
          note="We check it is in every channel first, and tell you which it is not in."
          options={apps}
          value={value}
          onChange={onChange}
          divided={divided}
        />
      )}
    </>
  );
}
