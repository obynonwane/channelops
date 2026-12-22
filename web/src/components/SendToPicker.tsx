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

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="flex items-center gap-2 text-sm py-1">
      <input type="checkbox" aria-label={label} checked={checked} onChange={onChange} />
      <span>{label}</span>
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
      <div className="flex flex-wrap gap-4">
        {modes.map((m) => (
          <label key={m.mode} className="flex items-center gap-2">
            <input
              type="radio"
              name="send-to-mode"
              aria-label={m.label}
              checked={value.mode === m.mode}
              onChange={() => onChange({ mode: m.mode, audienceIds: [], channelIds: [] })}
            />
            <span>{m.label}</span>
          </label>
        ))}
      </div>

      {value.mode === 'audiences' && (
        <div>
          {source.summary.audiences.map((o) => (
            <Check
              key={o.id}
              label={`${o.name} (${plural(o.channelCount, 'channel', 'channels')})`}
              checked={value.audienceIds.includes(o.id)}
              onChange={() => set({ audienceIds: toggle(value.audienceIds, o.id) })}
            />
          ))}
        </div>
      )}

      {value.mode === 'channels' && (
        <div className="space-y-3">
          <PickedRow
            picked={picked}
            onRemove={(id) => set({ channelIds: value.channelIds.filter((x) => x !== id) })}
            onClear={() => set({ channelIds: [] })}
          />
          <RecentRow source={source} pickedIds={value.channelIds} onPick={pickRecent} />
          {source.summary.audiences.length > 0 && (
            <button
              type="button"
              className="text-xs rounded-lg px-3 py-1.5 border border-slate-300 hover:bg-slate-50"
              onClick={useOneFromEach}
            >
              One from each audience
            </button>
          )}
          {chooseFailed && <p className="text-xs text-slate-600">Could not choose channels. Try again.</p>}
          <ChannelSearch source={source} pickedIds={value.channelIds} onToggle={toggleChannel} onSeen={remember} />
        </div>
      )}
    </div>
  );
}
