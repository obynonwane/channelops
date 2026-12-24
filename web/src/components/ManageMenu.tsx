'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export type ManageItem = { key: string; label: string; danger?: boolean; onSelect: () => void };

/** One button that opens a short list of actions. Arrow keys move, Escape closes and returns to the button. */
export default function ManageMenu({ items, label = 'Manage' }: { items: ManageItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const entries = () => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const away = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!open) return;
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const move = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (e.key === 'Escape') close();
    else if (move !== undefined) {
      e.preventDefault();
      all[(move + all.length) % all.length]?.focus();
    }
  }

  return (
    <div ref={root} style={{ position: 'relative' }} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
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
          className="shadow-lg"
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
          }}
        >
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className="w-full text-left text-sm rounded-md px-3 py-2 hover:bg-slate-50"
                style={{ color: item.danger ? 'var(--color-error)' : 'var(--color-text)' }}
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
