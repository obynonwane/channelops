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

/** Every channel under the connection, a page at a time, with a search box. */
function AllChannelsList({
  all,
  onRemove,
  onClose,
}: {
  all: AllChannels;
  onRemove?: ((channelId: string) => Promise<string | void> | void) | undefined;
  onClose: () => void;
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
    <div style={{ margin: '6px 0 0 18px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search channels"
          aria-label="Search channels"
          maxLength={100}
          style={{ fontSize: 13, padding: '4px 8px', border: '1px solid var(--color-border)', borderRadius: 6 }}
        />
        <button type="button" style={linkButton} onClick={onClose}>
          Show fewer
        </button>
      </div>
      {list.loading ? (
        <p style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>Loading channels…</p>
      ) : list.rows.length === 0 && !list.failed ? (
        <p style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>No channels match.</p>
      ) : (
        <ChannelList channels={list.rows} onRemove={remove} />
      )}
      <ShowMore
        shown={list.rows.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        failed={list.failed}
        noun="channels"
        onMore={() => void list.loadMore()}
        onRetry={() => void list.retry()}
      />
    </div>
  );
}

/** The channels under one connection, each with whether it can be sent to. A connection with more than a few shows the first ones and "Show all". */
export default function ConnectionChannels({
  channels,
  emptyHint,
  onRemove,
  all,
}: {
  channels: ConnectionChannel[];
  emptyHint: string;
  onRemove?: (channelId: string) => Promise<string | void> | void;
  all?: AllChannels;
}) {
  const [expanded, setExpanded] = useState(false);
  if (channels.length === 0) {
    if (!emptyHint) return null;
    return <p style={{ margin: '4px 0 0 18px', fontSize: 12, color: 'var(--color-text-secondary)' }}>{emptyHint}</p>;
  }
  if (all && expanded) return <AllChannelsList all={all} onRemove={onRemove} onClose={() => setExpanded(false)} />;
  return (
    <>
      <ChannelList channels={channels} onRemove={onRemove} />
      {all && all.total > channels.length && (
        <button type="button" style={{ ...linkButton, margin: '6px 0 0 18px' }} onClick={() => setExpanded(true)}>
          {`Show all ${all.total.toLocaleString('en-US')} channels`}
        </button>
      )}
    </>
  );
}
