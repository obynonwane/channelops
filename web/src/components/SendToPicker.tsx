'use client';

import { useCallback, useState } from 'react';
import type { PickChannel } from '../lib/api';
import ChannelSearch from './send-to/ChannelSearch';
import PickedRow from './send-to/PickedRow';
import RecentRow from './send-to/RecentRow';
import { useChannelSource, type ChannelSource, type PickedChannel, type StaticChannel } from './send-to/sources';

export type SendTo = { mode: 'all' | 'audiences' | 'channels'; audienceIds: string[]; channelIds: string[] };

type Props = {
  value: SendTo;
  onChange: (next: SendTo) => void;
  allowEveryone?: boolean;
  /** Channels of this Space are searched on the server. */
  spaceId?: string;
  /** A ready-made list, searched in the browser. Used instead of `spaceId` when given. */
  channels?: StaticChannel[];
  /** Names for picks the picker has not listed yet, such as the recipients of a saved draft. */
  knownChannels?: PickedChannel[];
};

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const MODES: { mode: SendTo['mode']; label: string }[] = [
  { mode: 'all', label: 'Everyone' },
  { mode: 'audiences', label: 'Audiences' },
  { mode: 'channels', label: 'Specific channels' },
];

const accent = { accentColor: 'var(--color-brand)' } as const;

function AudienceRow({
  name,
  count,
  checked,
  onChange,
}: {
  name: string;
  count: number;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className="flex items-center gap-3 text-sm"
      style={{
        padding: '10px 12px',
        borderRadius: 10,
        cursor: 'pointer',
        border: `1px solid ${checked ? 'var(--color-brand-border)' : 'var(--color-border)'}`,
        background: checked ? 'var(--color-brand-light)' : 'var(--color-surface)',
      }}
    >
      <input
        type="checkbox"
        aria-label={`${name} (${plural(count, 'channel', 'channels')})`}
        checked={checked}
        onChange={onChange}
        style={accent}
      />
      <span style={{ fontWeight: 600 }}>{name}</span>
      <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{plural(count, 'channel', 'channels')}</span>
    </label>
  );
}

function Segment({ label, checked, onSelect }: { label: string; checked: boolean; onSelect: () => void }) {
  return (
    <label
      className="focus-within:ring-2"
      style={{
        position: 'relative',
        flex: 1,
        textAlign: 'center',
        padding: '8px 14px',
        borderRadius: 8,
        cursor: 'pointer',
        fontSize: 13,
        fontWeight: 600,
        background: checked ? 'var(--color-brand)' : 'transparent',
        color: checked ? 'var(--color-surface)' : 'var(--color-text-secondary)',
      }}
    >
      <input
        type="radio"
        name="send-to-mode"
        aria-label={label}
        checked={checked}
        onChange={onSelect}
        className="sr-only"
      />
      {label}
    </label>
  );
}

function loadStatus(source: ChannelSource | null, failed: boolean, retry: () => void) {
  if (!source && failed) {
    return (
      <p className="text-sm text-slate-600">
        Could not load channels.{' '}
        <button type="button" className="underline" onClick={retry}>
          Try again
        </button>
      </p>
    );
  }
  if (!source) return <p className="text-sm text-slate-500">Loading channels…</p>;
  if (source.summary.total === 0) {
    return <p className="text-sm text-slate-500">There are no channels in this Space yet.</p>;
  }
  return null;
}

export default function SendToPicker({
  value,
  onChange,
  allowEveryone = true,
  spaceId,
  channels,
  knownChannels,
}: Props) {
  const { source, failed, retry } = useChannelSource(spaceId, channels);
  const [chooseFailed, setChooseFailed] = useState(false);
  const [known, setKnown] = useState<Record<string, PickedChannel>>({});
  const [lastSeeded, setLastSeeded] = useState<PickedChannel[] | undefined>(undefined);
  if (knownChannels && knownChannels !== lastSeeded) {
    setLastSeeded(knownChannels);
    setKnown((old) => ({ ...Object.fromEntries(knownChannels.map((c) => [c.id, c])), ...old }));
  }
  const modes = allowEveryone ? MODES : MODES.filter((m) => m.mode !== 'all');
  const set = (patch: Partial<SendTo>) => onChange({ ...value, ...patch });

  const remember = useCallback((list: PickedChannel[]) => {
    setKnown((old) => {
      const next = { ...old };
      for (const c of list) next[c.id] = { id: c.id, name: c.name, ...(c.platform && { platform: c.platform }) };
      return next;
    });
  }, []);
  const toggleChannel = (c: PickChannel) => {
    remember([c]);
    set({ channelIds: toggle(value.channelIds, c.id) });
  };
  const pickRecent = (c: PickedChannel) => {
    remember([c]);
    set({ channelIds: [...value.channelIds, c.id] });
  };
  const useOneFromEach = async () => {
    if (!source) return;
    setChooseFailed(false);
    try {
      const chosen = await source.oneFromEach();
      remember(chosen);
      set({ channelIds: chosen.map((c) => c.id) });
    } catch {
      setChooseFailed(true);
    }
  };

  const status = loadStatus(source, failed, retry);
  if (status || !source) return status;

  const picked = value.channelIds.map((id) => known[id] ?? { id, name: 'Channel' });

  return (
    <div className="space-y-3 text-sm">
      <div
        role="radiogroup"
        aria-label="Send to"
        style={{
          display: 'flex',
          gap: 4,
          padding: 4,
          borderRadius: 10,
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
        }}
      >
        {modes.map((m) => (
          <Segment
            key={m.mode}
            label={m.label}
            checked={value.mode === m.mode}
            onSelect={() => onChange({ mode: m.mode, audienceIds: [], channelIds: [] })}
          />
        ))}
      </div>

      {value.mode === 'audiences' && (
        <div style={{ display: 'grid', gap: 8 }}>
          {source.summary.audiences.map((o) => (
            <AudienceRow
              key={o.id}
              name={o.name}
              count={o.channelCount}
              checked={value.audienceIds.includes(o.id)}
              onChange={() => set({ audienceIds: toggle(value.audienceIds, o.id) })}
            />
          ))}
        </div>
      )}

      {value.mode === 'channels' && (
        <div className="space-y-3">
          <ChannelSearch source={source} pickedIds={value.channelIds} onToggle={toggleChannel} onSeen={remember}>
            <RecentRow source={source} pickedIds={value.channelIds} onPick={pickRecent} />
          </ChannelSearch>
          <PickedRow
            picked={picked}
            onRemove={(id) => set({ channelIds: value.channelIds.filter((x) => x !== id) })}
            onClear={() => set({ channelIds: [] })}
          >
            {source.summary.audiences.length > 0 && (
              <button
                type="button"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border-strong)',
                  borderRadius: 8,
                  padding: '6px 12px',
                  cursor: 'pointer',
                  fontSize: 12,
                  color: 'var(--color-text)',
                  fontWeight: 600,
                }}
                onClick={useOneFromEach}
              >
                One from each audience
              </button>
            )}
          </PickedRow>
          {chooseFailed && <p className="text-xs text-slate-600">Could not choose channels. Try again.</p>}
        </div>
      )}
    </div>
  );
}
