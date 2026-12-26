'use client';

import { useEffect, useState } from 'react';

export type PartnerChoice = { id: string; name: string };

type Props = {
  id: string;
  label: string;
  chosen: PartnerChoice | null;
  search: (typed: string) => Promise<PartnerChoice[]>;
  onChoose: (partner: PartnerChoice | null) => void;
};

const WAIT_MS = 250;

export default function PartnerSearch({ id, label, chosen, search, onChoose }: Props) {
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<PartnerChoice[]>([]);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (chosen) return;
    let current = true;
    const timer = setTimeout(() => {
      search(typed.trim())
        .then((rows) => {
          if (!current) return;
          setFound(rows);
          setFailed(false);
          setLoaded(true);
        })
        .catch(() => {
          if (!current) return;
          setFound([]);
          setFailed(true);
        });
    }, WAIT_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [typed, chosen, search]);

  if (chosen) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 bg-white border border-[var(--color-border-strong)] text-slate-900 text-sm">
        <span>{chosen.name}</span>
        <button
          type="button"
          onClick={() => onChoose(null)}
          aria-label={`Change ${label.toLowerCase()}`}
          className="text-slate-500 hover:text-slate-900"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 text-sm">
      <input
        id={id}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="Type to search partners"
        className="w-full rounded-lg px-3 py-2 bg-white border border-[var(--color-border-strong)] text-slate-900 focus:outline-none focus:border-[var(--color-brand)]"
      />
      {failed && <p className="text-slate-500">Could not load partners. Try again.</p>}
      {!failed && loaded && found.length === 0 && <p className="text-slate-500">No partners match.</p>}
      <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
        {found.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChoose(p)}
            className="rounded-lg px-3 py-1.5 text-left bg-white border border-[var(--color-border)] text-slate-800 hover:bg-[var(--color-surface-subtle)]"
          >
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
