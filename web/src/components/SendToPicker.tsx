'use client';

import type { Channel } from '../lib/api';

type PickableChannel = Pick<Channel, 'id' | 'name' | 'platform' | 'audiences'>;

export type SendTo = { mode: 'all' | 'audiences' | 'channels'; audienceIds: string[]; channelIds: string[] };

type Props = {
  channels: PickableChannel[];
  value: SendTo;
  onChange: (next: SendTo) => void;
  allowEveryone?: boolean;
};

type AudienceOption = { id: string; name: string; channels: PickableChannel[] };

function audienceOptions(channels: PickableChannel[]): AudienceOption[] {
  const byId = new Map<string, AudienceOption>();
  for (const channel of channels) {
    for (const a of channel.audiences ?? []) {
      const entry = byId.get(a.id) ?? { id: a.id, name: a.name, channels: [] };
      entry.channels.push(channel);
      byId.set(a.id, entry);
    }
  }
  return [...byId.values()].sort((x, y) => x.name.localeCompare(y.name));
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One channel for each audience, preferring a channel that covers several audiences at once. */
function oneFromEach(options: AudienceOption[]): string[] {
  const covered = new Set<string>();
  const picked: string[] = [];
  for (const option of options) {
    if (covered.has(option.id)) continue;
    const best = option.channels.reduce((a, b) => {
      const gain = (c: PickableChannel) => (c.audiences ?? []).filter((x) => !covered.has(x.id)).length;
      return gain(b) > gain(a) ? b : a;
    });
    picked.push(best.id);
    for (const a of best.audiences ?? []) covered.add(a.id);
  }
  return picked;
}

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

export default function SendToPicker({ channels, value, onChange, allowEveryone = true }: Props) {
  const options = audienceOptions(channels);
  const modes = allowEveryone ? MODES : MODES.filter((m) => m.mode !== 'all');
  const set = (patch: Partial<SendTo>) => onChange({ ...value, ...patch });

  if (channels.length === 0) {
    return <p className="text-sm text-slate-500">There are no channels in this Space yet.</p>;
  }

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
          {options.map((o) => (
            <Check
              key={o.id}
              label={`${o.name} (${plural(o.channels.length, 'channel', 'channels')})`}
              checked={value.audienceIds.includes(o.id)}
              onChange={() => set({ audienceIds: toggle(value.audienceIds, o.id) })}
            />
          ))}
        </div>
      )}

      {value.mode === 'channels' && (
        <div className="space-y-3">
          <button
            type="button"
            className="text-xs rounded-lg px-3 py-1.5 border border-slate-300 hover:bg-slate-50"
            onClick={() => set({ channelIds: oneFromEach(options) })}
          >
            One from each audience
          </button>
          {options.map((o) => (
            <div key={o.id}>
              <p className="text-xs font-semibold text-slate-600 mb-1">{o.name}</p>
              {o.channels.map((c) => (
                <Check
                  key={c.id}
                  label={c.name}
                  checked={value.channelIds.includes(c.id)}
                  onChange={() => set({ channelIds: toggle(value.channelIds, c.id) })}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
