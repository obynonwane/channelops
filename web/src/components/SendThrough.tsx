'use client';

import { useTelegramBots } from '../lib/use-telegram-bots';

export type Via = Record<string, string>;

const DEFAULT = '';

/**
 * Which Telegram bot sends. Shown only when the organisation has more than one; with one there is nothing to choose.
 * The server checks the bot is in each group before anything is sent and says which groups it is not in.
 */
export default function SendThrough({ value, onChange }: { value: Via; onChange: (next: Via) => void }) {
  const bots = useTelegramBots();

  if (bots.length < 2) return null;

  function choose(id: string) {
    const { telegram: _dropped, ...rest } = value;
    onChange(id === DEFAULT ? rest : { ...rest, telegram: id });
  }

  return (
    <div style={{ marginBottom: 20 }}>
      <label style={{ display: 'block', margin: '0 0 8px', fontSize: 13, fontWeight: 600 }} htmlFor="send-through">
        Send Telegram messages through
      </label>
      <select
        id="send-through"
        value={value['telegram'] ?? DEFAULT}
        onChange={(e) => choose(e.target.value)}
        className="rounded-lg px-3 py-2 text-sm"
        style={{ border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' }}
      >
        <option value={DEFAULT}>Each group&apos;s own bot</option>
        {bots.map((b) => (
          <option key={b.id} value={b.id}>
            {b.look.displayName || b.name}
          </option>
        ))}
      </select>
      <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
        We check the bot is in every group before sending, and tell you which groups it is not in.
      </p>
    </div>
  );
}
