'use client';

import { useEffect, useId, useRef, useState } from 'react';

/** A read-only value with a Copy button; the box also selects everything when focused. */
export default function CopyField({ label, value }: { label: string; value: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      input.current?.select();
      setState('failed');
    }
    timer.current = setTimeout(() => setState('idle'), 2000);
  }

  return (
    <div className="text-sm">
      <label htmlFor={id} style={{ color: 'var(--color-text-secondary)' }}>
        {label}
      </label>
      <div className="flex gap-2 mt-1">
        <input
          id={id}
          ref={input}
          className="w-full rounded-lg px-3 py-2 text-sm"
          style={{ border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-subtle)' }}
          value={value}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          onClick={copy}
          className="rounded-lg px-3 py-2 text-sm font-medium shrink-0"
          style={{ border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)' }}
        >
          {state === 'copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
      {state === 'failed' && (
        <p role="status" className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
          Could not copy. The address is selected, press Ctrl+C or Cmd+C.
        </p>
      )}
    </div>
  );
}
