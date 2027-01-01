'use client';

import { useEffect, useState } from 'react';
import ChannelEnvAndAudience, { audienceReady, envAndAudiences, type ChannelEnv } from './ChannelEnvAndAudience';
import PrivateChannelHelp from './PrivateChannelHelp';
import { connectors, type DiscordChannelKind, type DiscordPickerChannel } from '../lib/api';

type Props = {
  connectionId: string;
  onSync: (audiences: string[], env: ChannelEnv, channelIds: string[]) => void;
  onClose: () => void;
};

const KIND_LABEL: Record<DiscordChannelKind, string> = {
  text: 'Text',
  announcement: 'Announcement',
  voice: 'Voice',
  stage: 'Stage',
  forum: 'Forum',
  media: 'Media',
};

const note = { color: 'var(--color-text-secondary)', fontSize: 11 } as const;
const muted = { color: 'var(--color-text-secondary)', fontSize: 13 } as const;

const pill = {
  fontSize: 11,
  lineHeight: '16px',
  padding: '1px 8px',
  borderRadius: 999,
  background: 'var(--color-surface-subtle)',
  color: 'var(--color-text-secondary)',
  border: '1px solid var(--color-border)',
  whiteSpace: 'nowrap',
} as const;

const warnPill = {
  ...pill,
  background: 'var(--color-warning-light)',
  color: 'var(--color-warning)',
  borderColor: 'var(--color-warning)',
} as const;

const linkButton = {
  background: 'none',
  border: 0,
  padding: 0,
  cursor: 'pointer',
  fontSize: 12,
  color: 'var(--color-accent)',
  fontWeight: 500,
} as const;

function RowStatus({ ch }: { ch: DiscordPickerChannel }) {
  if (ch.connected) {
    return (
      <span style={{ ...note, whiteSpace: 'nowrap' }}>
        <span aria-hidden="true">✓ </span>
        <span>Already connected</span>
      </span>
    );
  }
  if (ch.leftOut) return <span style={pill}>Left out earlier</span>;
  return null;
}

function ChannelRow({ ch, on, onToggle }: { ch: DiscordPickerChannel; on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <label
      className={ch.connected ? undefined : 'discord-row'}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '8px 12px',
        borderBottom: '1px solid var(--color-border)',
        cursor: ch.connected ? 'default' : 'pointer',
      }}
    >
      <input
        type="checkbox"
        checked={on}
        disabled={ch.connected}
        onChange={(e) => onToggle(e.target.checked)}
        style={{ accentColor: 'var(--color-accent)', marginTop: 3 }}
      />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 500, opacity: ch.connected ? 0.7 : 1 }}>{ch.name}</span>
          <span style={pill}>{KIND_LABEL[ch.kind]}</span>
          {!ch.botCanPost && <span style={warnPill}>Bot has no access</span>}
        </span>
        {!ch.botCanPost && (
          <span style={{ ...note, display: 'block', marginTop: 2 }}>
            Add the bot to this channel in Discord, under Permissions.
          </span>
        )}
      </span>
      <RowStatus ch={ch} />
    </label>
  );
}

function SelectBar({ picked, total, onSetAll }: { picked: number; total: number; onSetAll: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between" style={{ paddingBottom: 6 }}>
      <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
        {picked} of {total} to connect
      </span>
      <span className="flex gap-3">
        <button type="button" style={linkButton} onClick={() => onSetAll(true)}>
          Select all
        </button>
        <button type="button" style={linkButton} onClick={() => onSetAll(false)}>
          Select none
        </button>
      </span>
    </div>
  );
}

function ChannelList({
  channels,
  failed,
  ticked,
  onToggle,
  onSetAll,
  onRetry,
}: {
  channels: DiscordPickerChannel[] | null;
  failed: boolean;
  ticked: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  onSetAll: (on: boolean) => void;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <p style={{ ...muted, color: 'var(--color-error)' }}>
        Could not load the channels.{' '}
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  }
  if (!channels) return <p style={muted}>Loading channels…</p>;
  if (channels.length === 0) return <p style={muted}>No channels found in this server.</p>;
  const fresh = channels.filter((c) => !c.connected);
  return (
    <div>
      <SelectBar picked={fresh.filter((c) => ticked.has(c.id)).length} total={fresh.length} onSetAll={onSetAll} />
      <div
        style={{
          maxHeight: 260,
          overflowY: 'auto',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
        }}
      >
        {channels.map((ch) => (
          <ChannelRow
            key={ch.id}
            ch={ch}
            on={ch.connected || ticked.has(ch.id)}
            onToggle={(on) => onToggle(ch.id, on)}
          />
        ))}
      </div>
    </div>
  );
}

function useDiscordChannels(connectionId: string) {
  const [channels, setChannels] = useState<DiscordPickerChannel[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setChannels(null);
    setFailed(false);
    connectors.discord
      .channels(connectionId)
      .then(({ channels: list }) => {
        if (!live) return;
        setChannels(list);
        setTicked(new Set(list.filter((c) => !c.connected && !c.leftOut && c.botCanPost).map((c) => c.id)));
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [connectionId, attempt]);

  return { channels, failed, ticked, setTicked, retry: () => setAttempt((n) => n + 1) };
}

export default function DiscordSyncModal({ connectionId, onSync, onClose }: Props) {
  const [names, setNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');
  const { channels, failed, ticked, setTicked, retry } = useDiscordChannels(connectionId);

  const fresh = (channels ?? []).filter((c) => !c.connected);
  const chosen = fresh.filter((c) => ticked.has(c.id)).map((c) => c.id);
  const toggle = (id: string, on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const setAll = (on: boolean) => setTicked(new Set(on ? fresh.map((c) => c.id) : []));

  return (
    <div
      role="dialog"
      aria-label="Sync Discord channels"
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
        <h2 className="text-base font-semibold">Sync Discord channels</h2>
        <p className="text-sm">
          Pick the channels of this server to connect. Anything you leave unticked stays out until you tick it here.
        </p>
        <ChannelList
          channels={channels}
          failed={failed}
          ticked={ticked}
          onToggle={toggle}
          onSetAll={setAll}
          onRetry={retry}
        />
        <PrivateChannelHelp platform="discord" />
        <ChannelEnvAndAudience env={env} onEnvChange={setEnv} audienceNames={names} onAudienceNamesChange={setNames} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!channels || !audienceReady(env, names) || chosen.length === 0}
            onClick={() => onSync(envAndAudiences(env, names).audiences, env, chosen)}
          >
            {chosen.length === 1 ? 'Connect 1 channel' : `Connect ${chosen.length} channels`}
          </button>
        </div>
      </div>
    </div>
  );
}
