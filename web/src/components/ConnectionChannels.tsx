'use client';

import { useState } from 'react';
import Link from 'next/link';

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
  startAsking = false,
  onClose,
}: {
  channel: { id: string; name: string };
  onRemove: (channelId: string) => Promise<string | void> | void;
  startAsking?: boolean;
  onClose?: () => void;
}) {
  const [asking, setAsking] = useState(startAsking);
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

  if (message) {
    return (
      <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'inline-flex', gap: 8 }}>
        {message}
        {onClose && (
          <button
            type="button"
            style={linkButton}
            onClick={() => {
              setMessage('');
              onClose();
            }}
          >
            Close
          </button>
        )}
      </span>
    );
  }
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
      <button
        type="button"
        style={linkButton}
        disabled={busy}
        onClick={() => {
          setAsking(false);
          onClose?.();
        }}
      >
        Cancel
      </button>
    </span>
  );
}

/** What a connection reaches: a count and a way to the Channels page, where channels are managed. */
export default function ConnectionChannels({
  platform,
  connectionId,
  count,
  noun = 'channels',
  label,
  needsAttention,
}: {
  platform: string;
  connectionId: string;
  count: number | undefined;
  noun?: 'channels' | 'groups';
  label?: string;
  needsAttention?: boolean;
}) {
  const one = noun === 'groups' ? 'group' : 'channel';
  const summary = count === undefined ? '' : `${count.toLocaleString('en-US')} ${count === 1 ? one : noun}`;
  const href = `/channels?${new URLSearchParams({ platform, connectionId }).toString()}`;
  return (
    <p style={{ margin: '8px 0 0 18px', fontSize: 13 }}>
      {label && <span style={{ color: 'var(--color-text-secondary)' }}>{label} · </span>}
      {summary && (
        <>
          <span style={{ fontWeight: 500, color: 'var(--color-text)' }}>{summary}</span>
          {needsAttention && <span style={{ color: 'var(--color-warning)' }}> · needs attention</span>}
          {' · '}
        </>
      )}
      <Link href={href} style={{ color: 'var(--color-accent)', fontWeight: 500 }}>
        Manage {noun} →
      </Link>
    </p>
  );
}
