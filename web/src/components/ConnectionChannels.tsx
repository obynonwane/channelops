'use client';

import { useState } from 'react';
import ChannelStatus from './ChannelStatus';
import { SharedTag } from './SharedTag';

export type ConnectionChannel = {
  id: string;
  name: string;
  env: string;
  healthStatus?: string | undefined;
  disconnectedAt?: string | null | undefined;
  isShared?: boolean | undefined;
};

const linkButton = {
  fontSize: 12,
  color: 'var(--color-text-secondary)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  padding: 0,
} as const;

export function RemoveControl({
  channel,
  onRemove,
}: {
  channel: ConnectionChannel;
  onRemove: (channelId: string) => Promise<string | void> | void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function confirm() {
    setBusy(true);
    try {
      setMessage((await onRemove(channel.id)) ?? '');
    } catch {
      setMessage('Could not remove this channel. Try again.');
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }

  if (message) return <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{message}</span>;
  if (!asking) {
    return (
      <button type="button" style={linkButton} onClick={() => setAsking(true)}>
        Remove
      </button>
    );
  }
  return (
    <span style={{ fontSize: 12, display: 'inline-flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <span>ChannelOps will stop sending to {channel.name} and leave it. Past messages stay in your history.</span>
      <button type="button" style={linkButton} disabled={busy} onClick={() => void confirm()}>
        Yes, remove
      </button>
      <button type="button" style={linkButton} disabled={busy} onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}

/** The channels under one connection, each with whether it can be sent to. */
export default function ConnectionChannels({
  channels,
  emptyHint,
  onRemove,
}: {
  channels: ConnectionChannel[];
  emptyHint: string;
  onRemove?: (channelId: string) => Promise<string | void> | void;
}) {
  if (channels.length === 0) {
    return <p style={{ margin: '4px 0 0 18px', fontSize: 12, color: 'var(--color-text-secondary)' }}>{emptyHint}</p>;
  }
  return (
    <ul style={{ listStyle: 'none', margin: '6px 0 0 18px', padding: 0, display: 'grid', gap: 4 }}>
      {channels.map((c) => (
        <li key={c.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, fontSize: 13 }}>
          <span style={{ fontWeight: 500, color: 'var(--color-text)' }}>{c.name}</span>
          {c.isShared && <SharedTag />}
          {c.env === 'test' && <span style={{ fontSize: 12, color: 'var(--color-warning)' }}>Test</span>}
          <ChannelStatus healthStatus={c.healthStatus} disconnectedAt={c.disconnectedAt} showReconnect={false} />
          {onRemove && <RemoveControl channel={c} onRemove={onRemove} />}
        </li>
      ))}
    </ul>
  );
}
