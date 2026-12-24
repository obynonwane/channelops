'use client';

import { useEffect, useRef, useState } from 'react';

export type ManageItem = { key: string; label: string; danger?: boolean; onSelect: () => void };

/** One button that opens a short list of actions. Closes on a pick, a click elsewhere, or Escape. */
export default function ManageMenu({ items, label = 'Manage' }: { items: ManageItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div ref={root} style={{ position: 'relative' }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-sm font-medium rounded-lg px-3 py-1.5"
        style={{
          border: '1px solid var(--color-border-strong)',
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
        }}
      >
        {label} ▾
      </button>
      {open && (
        <ul
          role="menu"
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 4px)',
            minWidth: 190,
            zIndex: 20,
            padding: 4,
            borderRadius: 10,
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
          }}
        >
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className="w-full text-left text-sm rounded-md px-3 py-2 hover:bg-slate-50"
                style={{ color: item.danger ? 'var(--color-error, #dc2626)' : 'var(--color-text)' }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
