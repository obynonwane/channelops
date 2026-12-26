'use client';

import { useEffect, useId, useState } from 'react';
import { allAudiences } from '../lib/all-audiences';
import { useSpace } from '../contexts/SpaceContext';
import { useAddingSpaceId } from '../lib/use-adding-space';

type Props = { value: string[]; onChange: (names: string[]) => void };

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function useExistingAudiences(): string[] {
  const { activeSpaceId } = useSpace();
  const addingSpaceId = useAddingSpaceId();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    allAudiences()
      .then((all) => live && setNames(all.map((a) => a.name)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [activeSpaceId, addingSpaceId]);
  return names;
}

export default function AudiencePicker({ value, onChange }: Props) {
  const inputId = useId();
  const existing = useExistingAudiences();
  const [typed, setTyped] = useState('');
  const name = typed.trim();
  const isNew = name !== '' && !existing.some((e) => sameName(e, name));
  const suggestions = existing.filter((e) => !value.some((v) => sameName(v, e)));

  function add(raw: string) {
    const next = raw.trim();
    if (next !== '' && !value.some((v) => sameName(v, next))) onChange([...value, next]);
    setTyped('');
  }

  return (
    <div className="space-y-2 text-sm">
      <label htmlFor={inputId} className="block text-slate-600">
        Audience
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {value.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 bg-white border border-slate-300 text-slate-800"
          >
            {v}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== v))}
              aria-label={`Remove ${v}`}
              className="text-slate-500 hover:text-slate-900"
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={inputId}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => add(typed)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(typed);
            }
          }}
          placeholder={value.length === 0 ? 'For example RPC, Validators, Exchanges' : 'Add another'}
          className="min-w-[10rem] flex-1 rounded-lg px-3 py-2 bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)]"
        />
      </div>
      {isNew && <p className="text-slate-500">New audience: it will be created.</p>}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full px-2.5 py-1 border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {value.length === 0 && <p className="text-slate-500">Pick at least one audience.</p>}
    </div>
  );
}
