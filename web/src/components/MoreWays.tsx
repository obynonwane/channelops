'use client';

import { useState, type ReactNode } from 'react';

/** The quiet extras of a card, folded away. The content stays mounted so what someone typed survives closing it. */
export default function MoreWays({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderTop: '1px solid var(--color-border)', marginTop: 16, paddingTop: 10 }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-sm"
        style={{
          color: 'var(--color-text-secondary)',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        {label} {open ? '▾' : '▸'}
      </button>
      <div hidden={!open} className="mt-3 space-y-3">
        {children}
      </div>
    </div>
  );
}
