'use client';

import { useEffect, useState } from 'react';
import ChannelEnvAndAudience, { audienceReady, envAndAudiences, type ChannelEnv } from './ChannelEnvAndAudience';
import ShowMore from './ShowMore';
import SlackSetupCheck from './SlackSetupCheck';
import { connectors, type SlackPickerChannel } from '../lib/api';
import { useDebounced } from '../lib/use-debounced';
import { usePagedList } from '../lib/use-paged-list';

type Props = {
  connectionId: string;
  env: ChannelEnv;
  onEnvChange: (env: ChannelEnv) => void;
  audienceNames: string[];
  onAudienceChange: (names: string[]) => void;
  onClose: () => void;
  onLoadFailed: (failed: boolean) => void;
};

const muted = { color: 'var(--color-text-secondary)', fontSize: 13, padding: '16px 0' } as const;

type List = ReturnType<typeof usePagedList<SlackPickerChannel>>;

function PickerRow({
  channel,
  on,
  onToggle,
}: {
  channel: SlackPickerChannel;
  on: boolean;
  onToggle: (on: boolean) => void;
}) {
  const needsInvite = channel.is_private && !channel.is_member && !channel.added;
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 0',
        cursor: needsInvite ? 'default' : 'pointer',
        opacity: needsInvite ? 0.7 : 1,
        borderBottom: '1px solid var(--color-border)',
      }}
    >
      <input
        type="checkbox"
        checked={on}
        disabled={channel.added || needsInvite}
        onChange={(e) => onToggle(e.target.checked)}
      />
      <span style={{ fontSize: 13, flex: 1 }}>#{channel.name}</span>
      {channel.added && <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>Already added</span>}
      {channel.is_private && <span style={{ fontSize: 11, color: '#94A3B8' }}>private</span>}
      {needsInvite && (
        <span style={{ fontSize: 11, color: '#B45309' }}>Invite the app first: type /invite in that channel</span>
      )}
      {channel.is_ext_shared && (
        <span
          style={{
            fontSize: 11,
            color: '#B45309',
            background: 'rgba(245,158,11,0.1)',
            padding: '1px 6px',
            borderRadius: 4,
          }}
        >
          Shared with another company
        </span>
      )}
    </label>
  );
}

function PickerList({
  list,
  q,
  isOn,
  onToggle,
}: {
  list: List;
  q: string;
  isOn: (ch: SlackPickerChannel) => boolean;
  onToggle: (ch: SlackPickerChannel, on: boolean) => void;
}) {
  if (list.loading) return <p style={muted}>Loading channels…</p>;
  if (list.failed && list.rows.length === 0) {
    return (
      <p style={{ ...muted, color: 'var(--color-error)' }}>
        Could not load the channels.{' '}
        <button type="button" className="btn" onClick={() => void list.retry()}>
          Try again
        </button>
        .
      </p>
    );
  }
  if (list.rows.length === 0 && list.hasMore) {
    return (
      <>
        <p style={muted}>Nothing yet in the channels read so far.</p>
        <ShowMore
          shown={0}
          total={null}
          hasMore
          loading={list.loadingMore}
          failed={false}
          noun="channels"
          onMore={() => void list.loadMore()}
          onRetry={() => void list.retry()}
        />
      </>
    );
  }
  if (list.rows.length === 0)
    return <p style={muted}>{q ? 'No channels match.' : 'No channels found in this workspace.'}</p>;
  return (
    <>
      {list.rows.map((ch) => (
        <PickerRow key={ch.id} channel={ch} on={isOn(ch)} onToggle={(on) => onToggle(ch, on)} />
      ))}
      <ShowMore
        shown={list.rows.length}
        total={null}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        failed={list.failed}
        noun="channels"
        onMore={() => void list.loadMore()}
        onRetry={() => void list.retry()}
      />
    </>
  );
}

const plainButton = {
  whiteSpace: 'nowrap',
  fontSize: 13,
  color: 'var(--color-text-secondary)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
} as const;

function PickerActions(props: {
  usable: boolean;
  importing: boolean;
  count: number;
  canImport: boolean;
  sharedPicked: boolean;
  message: string;
  onImport: () => void;
  onClose: () => void;
}) {
  const { usable, importing, count, canImport, sharedPicked, message, onImport, onClose } = props;
  return (
    <div
      style={{
        padding: '16px 24px',
        borderTop: usable ? 'none' : '1px solid var(--surface-border)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
      }}
    >
      {usable && (
        <button
          disabled={importing || !canImport}
          onClick={onImport}
          className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
          style={{ whiteSpace: 'nowrap' }}
        >
          {importing ? 'Importing…' : `Import ${count} channel${count === 1 ? '' : 's'}`}
        </button>
      )}
      <button onClick={onClose} style={plainButton}>
        {usable ? 'Skip for now' : 'Close'}
      </button>
      {sharedPicked && (
        <span style={{ fontSize: 12, color: '#B45309', flexBasis: '100%' }}>
          People from another company can read what you send to shared channels.
        </span>
      )}
      {message && (
        <span style={{ fontSize: 12, color: 'var(--color-error)', flexBasis: '100%', whiteSpace: 'pre-line' }}>
          {message}
        </span>
      )}
    </div>
  );
}

/** Slack's channels for one workspace, a page at a time, with search. Only the channels ticked here are added. */
export default function SlackChannelPicker({
  connectionId,
  env,
  onEnvChange,
  audienceNames,
  onAudienceChange,
  onClose,
  onLoadFailed,
}: Props) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [ticked, setTicked] = useState<Map<string, { channel: SlackPickerChannel; on: boolean }>>(new Map());
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');

  const list = usePagedList<SlackPickerChannel>(async (cursor) => {
    const page = await connectors.slack.pickerPage(connectionId, { cursor, q });
    return { items: page.channels, nextCursor: page.nextCursor };
  }, `${connectionId}|${q}`);
  const loadFailed = list.failed && list.rows.length === 0;
  useEffect(() => onLoadFailed(loadFailed), [loadFailed, onLoadFailed]);

  const toAdd = [...ticked.values()].filter((t) => t.on && !t.channel.added);
  const usable = !loadFailed && (list.loading || list.rows.length > 0 || q !== '');

  async function importPicked() {
    setImporting(true);
    setMessage('');
    try {
      const result = await connectors.slack.importChannels(connectionId, {
        channelIds: toAdd.map((t) => t.channel.id),
        ...envAndAudiences(env, audienceNames),
      });
      if (result.refused?.length) {
        const refusedNames = new Set(result.refused.map((r) => r.name));
        setTicked((prev) => new Map([...prev].filter(([, t]) => refusedNames.has(t.channel.name))));
        setMessage(
          [`Added ${result.imported ?? 0}. Not added:`, ...result.refused.map((r) => `${r.name}: ${r.reason}`)].join(
            '\n',
          ),
        );
        return;
      }
      onClose();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Select channels to import"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--overlay-dim)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 16,
          width: '100%',
          maxWidth: 480,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto',
        }}
      >
        <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--surface-border)' }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>Select channels to import</h3>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Only the channels you select will be imported.
          </p>
          <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
            Don&apos;t see a private or shared channel? In Slack, open the channel, go to Agents and apps and add
            ChannelOps, then choose channels again.
          </p>
          <div style={{ marginTop: 10 }}>
            <SlackSetupCheck connectionId={connectionId} />
          </div>
          {(usable || search !== '') && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search channels"
              aria-label="Search channels"
              maxLength={100}
              style={{
                marginTop: 10,
                width: '100%',
                fontSize: 13,
                padding: '6px 10px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
              }}
            />
          )}
        </div>
        <div style={{ flex: 1, minHeight: 200, overflowY: 'auto', padding: '8px 24px' }}>
          <PickerList
            list={list}
            q={q}
            isOn={(ch) => ticked.get(ch.id)?.on ?? ch.added}
            onToggle={(ch, on) => setTicked((prev) => new Map(prev).set(ch.id, { channel: ch, on }))}
          />
        </div>
        {usable && (
          <div style={{ padding: '12px 24px 0', borderTop: '1px solid var(--surface-border)' }}>
            <ChannelEnvAndAudience
              env={env}
              onEnvChange={onEnvChange}
              audienceNames={audienceNames}
              onAudienceNamesChange={onAudienceChange}
            />
          </div>
        )}
        <PickerActions
          usable={usable}
          importing={importing}
          count={toAdd.length}
          canImport={toAdd.length > 0 && audienceReady(env, audienceNames)}
          sharedPicked={toAdd.some((t) => t.channel.is_ext_shared)}
          message={message}
          onImport={() => void importPicked()}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
