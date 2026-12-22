'use client';

import type { PickedChannel } from './sources';

type Props = {
  picked: PickedChannel[];
  onRemove: (id: string) => void;
  onClear: () => void;
};

export default function PickedRow({ picked, onRemove, onClear }: Props) {
  if (picked.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-xs font-semibold text-slate-600">{picked.length} picked</span>
        <button type="button" className="text-xs text-slate-600 underline" onClick={onClear}>
          Clear all
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {picked.map((c) => (
          <li key={c.id} className="flex items-center gap-1 rounded-full border border-slate-300 px-2 py-0.5 text-xs">
            <span>{c.name}</span>
            <button
              type="button"
              aria-label={`Remove ${c.name}`}
              className="px-1 text-slate-600 hover:text-slate-900"
              onClick={() => onRemove(c.id)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
