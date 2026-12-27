'use client';

import { LEGACY_NAMES, findFields } from '../lib/merge-fields';
import type { MergeFieldSources } from '../lib/api';

type Source = MergeFieldSources[string]['source'];

const CHOICES: { value: Source; label: string }[] = [
  { value: 'receiver_field', label: "Each person's own value" },
  { value: 'receiver_name', label: "The person's name" },
  { value: 'message_value', label: 'The same words for everyone' },
  { value: 'as_written', label: 'Leave it as I wrote it' },
];

const box = {
  background: 'var(--color-surface-subtle)',
  border: '1px solid var(--color-border)',
  borderRadius: 10,
  padding: '14px 18px',
  marginBottom: 24,
};

const control = {
  border: '1px solid var(--color-border-strong)',
  borderRadius: 8,
  padding: '6px 10px',
  fontSize: 13,
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
};

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j] ?? 0;
      row[j] = Math.min(above + 1, (row[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = above;
    }
  }
  return row[b.length] ?? 0;
}

/** The saved field closest to this name, when this one is not saved and the two differ by a letter or two (one for short names). */
export function closeSavedName(name: string, saved: string[]): string | null {
  if (saved.includes(name)) return null;
  const allowed = name.length < 6 ? 1 : 2;
  let best: { name: string; d: number } | null = null;
  for (const s of saved) {
    const d = distance(name, s);
    if (d <= allowed && (!best || d < best.d)) best = { name: s, d };
  }
  return best?.name ?? null;
}

type Row = { name: string; choice: Source | 'automatic'; value: string; hint: string };

function rowFor(name: string, sources: MergeFieldSources, saved: string[]): Row {
  const chosen = sources[name];
  if (chosen) return { name, choice: chosen.source, value: chosen.value ?? '', hint: '' };
  if (LEGACY_NAMES.has(name)) return { name, choice: 'automatic', value: '', hint: 'Filled in for you.' };
  if (saved.includes(name)) return { name, choice: 'receiver_field', value: '', hint: '' };
  const near = closeSavedName(name, saved);
  const hint = near
    ? `Nothing fills this yet. Did you mean {{${near}}}?`
    : 'Nothing fills this yet, so it is sent as written.';
  return { name, choice: 'as_written', value: '', hint };
}

export function FieldsCard({
  title,
  source,
  emailSubject,
  sources,
  saved,
  onChange,
  onAdd,
}: {
  title: string;
  source: string;
  emailSubject: string;
  sources: MergeFieldSources;
  saved: string[];
  onChange: (next: MergeFieldSources) => void;
  onAdd: (name: string) => void;
}) {
  const used = findFields([title, source, emailSubject].join('\n'));
  if (used.length === 0 && saved.length === 0) return null;

  function pick(name: string, choice: Source) {
    onChange({ ...sources, [name]: choice === 'message_value' ? { source: choice, value: '' } : { source: choice } });
  }

  return (
    <div style={box} data-testid="fields-card">
      <p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>Message fields</p>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
        Write {'{{name}}'} anywhere in the title, subject or message, and each person gets their own words.
      </p>
      {used.map(({ name, fallback }) => {
        const row = rowFor(name, sources, saved);
        return (
          <div key={name} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <code style={{ fontSize: 13, color: 'var(--color-brand)', minWidth: 120 }}>{`{{${name}}}`}</code>
            {row.choice === 'automatic' ? (
              <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{row.hint}</span>
            ) : (
              <select
                aria-label={`Where {{${name}}} gets its words`}
                value={row.choice}
                onChange={(e) => pick(name, e.target.value as Source)}
                style={control}
              >
                {CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
            {row.choice === 'message_value' && (
              <input
                aria-label={`Words for {{${name}}}`}
                value={row.value}
                maxLength={1000}
                placeholder="What everyone sees"
                onChange={(e) => onChange({ ...sources, [name]: { source: 'message_value', value: e.target.value } })}
                style={{ ...control, flex: '1 1 200px' }}
              />
            )}
            {fallback !== null && (
              <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>If empty: “{fallback}”</span>
            )}
            {row.hint && row.choice !== 'automatic' && (
              <span style={{ flexBasis: '100%', fontSize: 12, color: 'var(--color-warning)' }}>{row.hint}</span>
            )}
          </div>
        );
      })}
      {saved.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Add a field:</span>
          {saved.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onAdd(name)}
              style={{ ...control, padding: '3px 10px', fontSize: 12, cursor: 'pointer' }}
            >
              {`{{${name}}}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
