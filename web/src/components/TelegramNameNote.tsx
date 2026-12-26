'use client';

import { useState } from 'react';
import { connectionsApi, type BotConnection } from '../lib/connections-api';
import { Toggle } from './Toggle';

const muted = { color: 'var(--color-text-secondary)' } as const;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

function NameLineSwitch({ bot, onChanged }: { bot: BotConnection; onChanged: () => void }) {
  const [show, setShow] = useState(bot.showNameLine);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function change(next: boolean) {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await connectionsApi.setNameLine(bot.id, next);
      setShow(next);
      setSaved(true);
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="rounded-lg p-3 flex items-start justify-between gap-4"
      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
    >
      <div className="text-sm">
        <p className="font-medium">Show our name at the top of Telegram messages</p>
        <p className="text-xs mt-0.5" style={muted}>
          Your organisation&apos;s name opens each message, above its title. Turn it off for a cleaner look. A channel
          shared with another company always keeps it, so readers know who it is from.
        </p>
        {saved && (
          <p className="text-xs mt-1" style={{ color: 'var(--color-success)' }} role="status">
            Saved. This switch changes straight away.
          </p>
        )}
        {error && (
          <p className="text-xs mt-1 text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
      <Toggle checked={show} onChange={change} disabled={busy} label="Show our name at the top of Telegram messages" />
    </div>
  );
}

/** What this bot puts at the top of a Telegram message, in plain words. */
export default function TelegramNameNote({ bot, onChanged }: { bot: BotConnection; onChanged: () => void }) {
  return (
    <div className="space-y-2">
      {bot.shared ? (
        <NameLineSwitch bot={bot} onChanged={onChanged} />
      ) : (
        <p className="text-xs" style={muted}>
          Telegram shows this bot&apos;s own name above every message, so no name line is added. The name here only
          labels the bot in this list.
        </p>
      )}
      <p className="text-xs" style={muted}>
        The picture is the one set for the bot in Telegram itself, so there is nothing to upload here.
      </p>
    </div>
  );
}
