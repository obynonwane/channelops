'use client';

import { useState } from 'react';
import ChannelStatus from './ChannelStatus';
import ShowMore from './ShowMore';
import { connectors } from '../lib/api';
import { useDebounced } from '../lib/use-debounced';
import { usePagedList } from '../lib/use-paged-list';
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

type AllChannels = { platform: 'slack' | 'telegram'; connectionId: string; total: number };

function ChannelList({
  channels,
  onRemove,
}: {
  channels: ConnectionChannel[];
  onRemove?: ((channelId: string) => Promise<string | void> | void) | undefined;
}) {
  return (
    <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'grid', gap: 4 }}>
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

/** Every channel under the connection, a page at a time, with a search box. */
function AllChannelsList({
  all,
  onRemove,
  noun,
}: {
  all: AllChannels;
  onRemove?: ((channelId: string) => Promise<string | void> | void) | undefined;
  noun: 'channels' | 'groups';
}) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const list = usePagedList<ConnectionChannel>(async (cursor) => {
    const page = await connectors.connectedChannels(all.platform, all.connectionId, { cursor, q });
    return { items: page.channels, nextCursor: page.nextCursor, total: page.total };
  }, `${all.connectionId}|${q}`);
  const remove = onRemove
    ? async (channelId: string) => {
        const message = await onRemove(channelId);
        void list.refresh();
        return message;
      }
    : undefined;

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${noun}`}
          aria-label="Search channels"
          maxLength={100}
          style={{ fontSize: 13, padding: '4px 8px', border: '1px solid var(--color-border)', borderRadius: 6 }}
        />
      </div>
      {list.loading ? (
        <p style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>Loading…</p>
      ) : list.rows.length === 0 && !list.failed ? (
        <p style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>None match.</p>
      ) : (
        <ChannelList channels={list.rows} onRemove={remove} />
      )}
      <ShowMore
        shown={list.rows.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        failed={list.failed}
        noun={noun}
        onMore={() => void list.loadMore()}
        onRetry={() => void list.retry()}
      />
    </div>
  );
}

const summaryOf = (count: number, noun: 'channels' | 'groups', label?: string) => {
  const one = noun === 'groups' ? 'group' : 'channel';
  return `${label ? `${label} · ` : ''}${count.toLocaleString('en-US')} ${count === 1 ? one : noun}`;
};

type Remove = ((channelId: string) => Promise<string | void> | void) | undefined;

function Opened({
  channels,
  all,
  noun,
  onRemove,
}: {
  channels: ConnectionChannel[];
  all: AllChannels | undefined;
  noun: 'channels' | 'groups';
  onRemove: Remove;
}) {
  if (all) return <AllChannelsList all={all} onRemove={onRemove} noun={noun} />;
  return <ChannelList channels={channels} onRemove={onRemove} />;
}

/** What a connection reaches: a count that opens the list. Nothing is listed, or loaded, until it is opened. */
export default function ConnectionChannels({
  channels,
  emptyHint,
  onRemove,
  all,
  noun = 'channels',
  label,
}: {
  channels: ConnectionChannel[];
  emptyHint: string;
  onRemove?: (channelId: string) => Promise<string | void> | void;
  all?: AllChannels;
  noun?: 'channels' | 'groups';
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const count = all?.total ?? channels.length;
  if (count === 0) {
    if (!emptyHint) return null;
    return <p style={{ margin: '4px 0 0 18px', fontSize: 12, color: 'var(--color-text-secondary)' }}>{emptyHint}</p>;
  }
  return (
    <div style={{ margin: '8px 0 0 18px' }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{ ...linkButton, fontSize: 13, color: 'var(--color-text)', fontWeight: 500 }}
      >
        {summaryOf(count, noun, label)} {open ? '▾' : '▸'}
      </button>
      {open && <Opened channels={channels} all={all} noun={noun} onRemove={onRemove} />}
    </div>
  );
}
