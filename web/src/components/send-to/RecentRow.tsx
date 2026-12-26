'use client';

import { useEffect, useState } from 'react';
import type { ChannelSource, PickedChannel } from './sources';

type Props = { source: ChannelSource; pickedIds: string[]; onPick: (channel: PickedChannel) => void };

export default function RecentRow({ source, pickedIds, onPick }: Props) {
  const [recent, setRecent] = useState<PickedChannel[]>([]);
  useEffect(() => {
    let stale = false;
    source
      .recent()
      .then((list) => !stale && setRecent(list))
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [source]);

  const choices = recent.filter((c) => !pickedIds.includes(c.id));
  if (choices.length === 0) return null;
  return (
    <div className="space-y-1" style={{ marginBottom: 12 }}>
      <p className="text-xs font-semibold text-slate-600">Recently used</p>
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            className="rounded-full px-3 py-1 text-xs"
            style={{ border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' }}
            onClick={() => onPick(c)}
          >
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
