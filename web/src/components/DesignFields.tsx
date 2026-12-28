'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import type { PictureRules } from './LookPictureField';

export const muted = { color: 'var(--color-text-secondary)' } as const;

export const PICTURES: PictureRules = {
  types: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
  maxBytes: 5 * 1024 * 1024,
  description: 'PNG, JPG, GIF or WebP, up to 5 MB.',
  wrongType: 'Use a PNG, JPG, GIF or WebP picture.',
  tooBig: 'That picture is larger than 5 MB. Use a smaller one.',
};
const HEX = /^#[0-9a-fA-F]{6}$/;

export function ColourField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = HEX.test(text);
  return (
    <label className="flex items-center gap-3 text-sm">
      <input
        type="color"
        aria-label={label}
        value={HEX.test(value) ? value : '#000000'}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        style={{ width: 40, height: 32, padding: 0, border: '1px solid var(--color-border)', borderRadius: 8 }}
      />
      <span className="flex-1">{label}</span>
      <input
        className="field"
        style={{ width: 100, borderColor: valid ? undefined : 'var(--color-error)' }}
        value={text}
        aria-label={`${label} code`}
        aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value);
          if (HEX.test(e.target.value)) onChange(e.target.value.toUpperCase());
        }}
      />
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: { value: T; text: string; style?: CSSProperties }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border border-[var(--color-border)] overflow-hidden text-sm"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
          className="px-3 py-1.5 font-semibold"
          style={{
            background: value === o.value ? 'var(--color-accent)' : 'var(--color-surface)',
            color: value === o.value ? '#fff' : 'var(--color-text-secondary)',
            ...o.style,
          }}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}
