import type { CSSProperties } from 'react';

export type StatusKind = 'waiting' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped';

const SIZE = 10;

const MARKERS: Record<StatusKind, CSSProperties> = {
  waiting: { border: '2.5px solid var(--color-signal)', borderRadius: '50%' },
  sent: { background: 'var(--color-status-sent)', borderRadius: '50%' },
  delivered: { background: 'var(--color-brand-ink)', borderRadius: '50%' },
  read: { background: 'var(--color-signal)', borderRadius: '50%' },
  skipped: { border: '2px solid var(--color-status-sent)', borderRadius: '50%', opacity: 0.8 },
  failed: { background: 'var(--color-error)', borderRadius: 2 },
};

/** The Sako status marker (ADR 0046): an open ring waits, a filled dot has arrived, a square failed. The word always sits beside it. */
export default function StatusDot({
  kind,
  label,
  onDark = false,
}: {
  kind: StatusKind;
  label: string;
  onDark?: boolean;
}) {
  return (
    <span
      className="inline-flex items-center gap-2 text-xs font-semibold"
      style={{ color: onDark ? 'var(--color-on-ink)' : kind === 'failed' ? 'var(--color-error)' : 'var(--color-text)' }}
    >
      <span
        aria-hidden="true"
        data-status-marker={kind}
        style={{
          width: SIZE,
          height: SIZE,
          boxSizing: 'border-box',
          display: 'inline-block',
          ...MARKERS[kind],
          ...(onDark && kind === 'delivered' ? { background: 'var(--color-on-ink)' } : {}),
        }}
      />
      {label}
    </span>
  );
}
