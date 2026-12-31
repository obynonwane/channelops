'use client';

import { useState } from 'react';
import { connectors, type DiscordOwnBotCheck } from '../lib/api';

type Props = { onConnected: (connectionId: string) => void; onClose: () => void };

const muted = { color: 'var(--color-text-secondary)', fontSize: 13 } as const;
const STEPS = [
  'Open discord.com/developers/applications and choose New Application.',
  'Under Bot, choose Reset Token and copy it. Turn on Message Content Intent so replies can be read.',
  'Paste the token below. It is kept encrypted and is never shown again.',
];

function Found({
  found,
  serverId,
  onServer,
  onRecheck,
}: {
  found: DiscordOwnBotCheck;
  serverId: string;
  onServer: (id: string) => void;
  onRecheck: () => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm">
        Bot found: <strong>{found.bot.name}</strong>
      </p>
      {found.messageContentIntent !== true && (
        <p style={{ ...muted, color: 'var(--color-warning)' }}>
          Message Content Intent looks off. Replies are read only when it is on, under Bot in your application.
        </p>
      )}
      {found.servers.length === 0 ? (
        <p style={muted}>
          Your bot is not in any server yet.{' '}
          <a href={found.installUrl} target="_blank" rel="noreferrer" className="underline">
            Add it to a server
          </a>
          , then{' '}
          <button type="button" className="btn" onClick={onRecheck}>
            Check again
          </button>
        </p>
      ) : (
        <label className="block text-sm">
          Server
          <select
            className="field w-full"
            value={serverId}
            onChange={(e) => onServer(e.target.value)}
            aria-label="Server"
          >
            {found.servers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

export default function DiscordOwnBotModal({ onConnected, onClose }: Props) {
  const [token, setToken] = useState('');
  const [found, setFound] = useState<DiscordOwnBotCheck | null>(null);
  const [serverId, setServerId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const check = () =>
    run(async () => {
      const result = await connectors.discord.ownBot.check(token.trim());
      setFound(result);
      setServerId(result.servers[0]?.id ?? '');
    });
  const connect = () =>
    run(async () => {
      const { connectionId } = await connectors.discord.ownBot.connect(token.trim(), serverId);
      onConnected(connectionId);
    });

  return (
    <div
      role="dialog"
      aria-label="Use your own Discord bot"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--overlay-dim)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="space-y-4"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 16,
          width: '100%',
          maxWidth: 520,
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: 24,
        }}
      >
        <h2 className="text-base font-semibold">Use your own Discord bot</h2>
        <p className="text-sm">Messages then come from your bot, with the name and picture you gave it in Discord.</p>
        <ol className="text-sm list-decimal pl-5 space-y-1">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <label className="block text-sm">
          Bot token
          <input
            type="password"
            className="field w-full"
            aria-label="Bot token"
            autoComplete="off"
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setFound(null);
            }}
          />
        </label>
        {found && <Found found={found} serverId={serverId} onServer={setServerId} onRecheck={() => void check()} />}
        {error && (
          <p role="alert" style={{ ...muted, color: 'var(--color-error)' }}>
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          {found ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !serverId}
              onClick={() => void connect()}
            >
              Connect server
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || token.trim().length < 20}
              onClick={() => void check()}
            >
              Check bot
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
