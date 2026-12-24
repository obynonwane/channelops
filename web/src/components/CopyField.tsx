'use client';

import { useState } from 'react';

/** A read-only value with a Copy button; the box also selects everything when focused. */
export default function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="text-sm">
      <label className="block">
        <span style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
        <div className="flex gap-2 mt-1">
          <input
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
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </label>
    </div>
  );
}
