'use client';

import { useState, type ReactNode } from 'react';

/** One plain line under a page title, with a "What is this for?" that opens in place. */
export function WhatIsThis({
  line,
  label = 'What is this for?',
  children,
}: {
  line: string;
  label?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: -12, marginBottom: 20 }}>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)' }}>
        {line}{' '}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            fontSize: 14,
            color: 'var(--color-accent)',
          }}
        >
          {label}
        </button>
      </p>
      {open && (
        <div
          style={{
            marginTop: 10,
            padding: '12px 16px',
            borderRadius: 8,
            fontSize: 14,
            lineHeight: 1.5,
            background: 'var(--color-surface-subtle)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
