'use client';

import type { ReactNode } from 'react';
import type { PickedChannel } from './sources';

type Props = {
  picked: PickedChannel[];
  onRemove: (id: string) => void;
  onClear: () => void;
  children?: ReactNode;
};

const linkButton = {
  background: 'none',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  fontSize: 12,
  color: 'var(--color-brand)',
  fontWeight: 600,
} as const;

export default function PickedRow({ picked, onRemove, onClear, children }: Props) {
  if (picked.length === 0 && !children) return null;
  return (
    <div
      role="group"
      aria-label="Your picks"
      style={{
        display: 'grid',
        gap: 10,
        ...(picked.length > 0 && { borderTop: '1px solid var(--color-border)', paddingTop: 12 }),
      }}
    >
      {picked.length > 0 && (
        <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: 0, padding: 0, listStyle: 'none' }}>
          {picked.map((c) => (
            <li
              key={c.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                borderRadius: 999,
                border: '1px solid var(--color-brand-border)',
                background: 'var(--color-brand-light)',
                padding: '2px 4px 2px 10px',
                fontSize: 12,
              }}
            >
              <span>{c.name}</span>
              <button
                type="button"
                aria-label={`Remove ${c.name}`}
                style={{ ...linkButton, color: 'var(--color-text-secondary)', padding: '0 6px', fontSize: 14 }}
                onClick={() => onRemove(c.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 12 }}>
        {picked.length > 0 && (
          <>
            <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{picked.length} picked</span>
            <button type="button" style={linkButton} onClick={onClear}>
              Clear all
            </button>
          </>
        )}
        {children}
      </div>
    </div>
  );
}
