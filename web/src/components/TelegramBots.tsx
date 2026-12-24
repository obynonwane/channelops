'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Audience } from '../lib/api';
import { allAudiences } from '../lib/all-audiences';
import { connectionsApi, type BotConnection, type DeletePreview } from '../lib/connections-api';

const box = { background: 'var(--surface)', border: '1px solid var(--surface-border)' } as const;
const muted = { color: 'var(--color-text-secondary)' } as const;
const field = 'w-full rounded-lg px-3 py-2 text-sm';
const fieldStyle = { border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' } as const;

const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

function LookForm({ bot, onSaved, onCancel }: { bot: BotConnection; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(bot.look.displayName ?? '');
  const [description, setDescription] = useState(bot.look.description ?? '');
  const [logo, setLogo] = useState(bot.look.logoUrl ?? '');
  const [error, setError] = useState('');

  async function save() {
    setError('');
    try {
      await connectionsApi.saveLook(bot.id, { displayName: name, description, logoUrl: logo });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="mt-3 space-y-2">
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
      <label className="block text-sm">
        <span style={muted}>Description</span>
        <input
          className={field}
          style={fieldStyle}
          value={description}
          maxLength={120}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        <span style={muted}>Picture address (https)</span>
        <input className={field} style={fieldStyle} value={logo} onChange={(e) => setLogo(e.target.value)} />
      </label>
      <p className="text-xs" style={muted}>
        Left empty, this bot uses your organisation&apos;s name and picture. A Space can use its own.
      </p>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={save}
          className="primary-btn px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
        >
          Save
        </button>
        <button type="button" onClick={onCancel} className="text-sm underline" style={muted}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function LimitForm({ bot, onSaved, onCancel }: { bot: BotConnection; onSaved: () => void; onCancel: () => void }) {
  const [all, setAll] = useState<Audience[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([allAudiences(), connectionsApi.audiences(bot.id)])
      .then(([list, current]) => {
        setAll(list);
        setChosen(current.audiences.map((a) => a.id));
      })
      .catch((err) => setError(messageOf(err)));
  }, [bot.id]);

  async function save() {
    setError('');
    try {
      await connectionsApi.setAudiences(bot.id, chosen);
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="mt-3">
      <p className="text-sm mb-2" style={muted}>
        Choose the audiences this bot may send to. Choose none to let it send to everyone.
      </p>
      {all === null && !error && <p className="text-sm">Loading audiences…</p>}
      {all?.map((a) => (
        <label key={a.id} className="flex items-center gap-2 text-sm py-0.5">
          <input
            type="checkbox"
            checked={chosen.includes(a.id)}
            onChange={() => setChosen((c) => (c.includes(a.id) ? c.filter((x) => x !== a.id) : [...c, a.id]))}
          />
          {a.name}
        </label>
      ))}
      {error && (
        <p className="text-sm text-red-600 mt-1" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2 mt-2">
        <button
          type="button"
          onClick={save}
          disabled={all === null}
          className="primary-btn px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
        >
          Save
        </button>
        <button type="button" onClick={onCancel} className="text-sm underline" style={muted}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function DeleteForm({ bot, onDone, onCancel }: { bot: BotConnection; onDone: () => void; onCancel: () => void }) {
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    connectionsApi
      .deletePreview(bot.id)
      .then(setPreview)
      .catch((err) => setError(messageOf(err)));
  }, [bot.id]);

  async function confirm() {
    setError('');
    try {
      await connectionsApi.remove(bot.id);
      onDone();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="mt-3 rounded-lg p-3" style={{ background: 'var(--color-error-light)' }}>
      {!preview && !error && <p className="text-sm">Checking what this would remove…</p>}
      {preview && (
        <>
          <p className="text-sm font-semibold">Delete {preview.name}?</p>
          {preview.channelsRemovedTotal > 0 ? (
            <p className="text-sm mt-1">
              Only this bot reaches {preview.channelsRemovedTotal === 1 ? 'this group' : 'these groups'}, so{' '}
              {preview.channelsRemovedTotal === 1 ? 'it' : 'they'} will be removed:{' '}
              {preview.channelsRemoved.map((c) => c.name).join(', ')}
              {preview.channelsRemovedTotal > preview.channelsRemoved.length
                ? ` and ${preview.channelsRemovedTotal - preview.channelsRemoved.length} more`
                : ''}
              .
            </p>
          ) : (
            <p className="text-sm mt-1">Every group it reaches is also reached by another bot, so none are removed.</p>
          )}
          <p className="text-sm mt-1">
            {preview.alsoRemoved.length > 0 ? `Also removed: ${preview.alsoRemoved.join(', ')}. ` : ''}Past messages
            stay in your history.
          </p>
          <div className="flex gap-2 mt-2">
            <button
              type="button"
              onClick={confirm}
              className="px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
              style={{ background: 'var(--color-error)' }}
            >
              Delete this bot
            </button>
            <button type="button" onClick={onCancel} className="text-sm underline" style={muted}>
              Keep it
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type Panel = 'look' | 'limit' | 'delete' | null;

function BotRow({ bot, onChanged }: { bot: BotConnection; onChanged: () => void }) {
  const [panel, setPanel] = useState<Panel>(null);
  const done = () => {
    setPanel(null);
    onChanged();
  };
  const link = (target: Exclude<Panel, null>, label: string) => (
    <button
      type="button"
      className="text-sm underline"
      style={muted}
      onClick={() => setPanel(panel === target ? null : target)}
    >
      {label}
    </button>
  );
  return (
    <li className="rounded-lg p-3" style={box}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-sm">
            {bot.look.displayName || bot.name}
            {bot.shared && (
              <span className="ml-2 text-xs font-normal" style={muted}>
                ChannelOps bot (shared)
              </span>
            )}
          </p>
          <p className="text-xs" style={muted}>
            {bot.name} · {bot.channelCount === 1 ? '1 group' : `${bot.channelCount} groups`}
            {bot.look.description ? ` · ${bot.look.description}` : ''}
          </p>
        </div>
        <div className="flex gap-3">
          {link('look', 'Name and picture')}
          {link('limit', 'Limit to audiences')}
          {!bot.shared && link('delete', 'Delete')}
        </div>
      </div>
      {panel === 'look' && <LookForm bot={bot} onSaved={done} onCancel={() => setPanel(null)} />}
      {panel === 'limit' && <LimitForm bot={bot} onSaved={done} onCancel={() => setPanel(null)} />}
      {panel === 'delete' && <DeleteForm bot={bot} onDone={done} onCancel={() => setPanel(null)} />}
    </li>
  );
}

/** Every Telegram bot of the organisation, each with its own name, picture, description, audience limit and delete. */
export default function TelegramBots({ refreshKey, onChanged }: { refreshKey?: number; onChanged?: () => void }) {
  const [bots, setBots] = useState<BotConnection[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    let stale = false;
    connectionsApi
      .listAll('telegram')
      .then((list) => {
        if (stale) return;
        setError('');
        setBots(list);
      })
      .catch((err) => !stale && setError(messageOf(err)));
    return () => {
      stale = true;
    };
  }, []);
  useEffect(load, [load, refreshKey]);

  const changed = useCallback(() => {
    load();
    onChanged?.();
  }, [load, onChanged]);

  if (error) return <p className="text-sm text-red-600 mt-3">{error}</p>;
  if (!bots || bots.length === 0) return null;
  return (
    <div className="mt-4 mb-4">
      <p className="text-sm font-semibold mb-2">Your Telegram bots</p>
      <ul className="space-y-2">
        {bots.map((b) => (
          <BotRow key={b.id} bot={b} onChanged={changed} />
        ))}
      </ul>
    </div>
  );
}
