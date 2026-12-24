import type { ReactNode } from 'react';

/** A numbered step: the number in a small circle, a title, then what to do. */
export default function StepCard({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section
      className="rounded-xl p-4 flex gap-3"
      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
    >
      <span
        aria-hidden
        className="flex items-center justify-center text-xs font-semibold shrink-0"
        style={{
          width: 24,
          height: 24,
          borderRadius: 999,
          background: 'var(--color-brand-light)',
          color: 'var(--color-brand)',
        }}
      >
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <h4 className="text-sm font-semibold">{title}</h4>
        {children}
      </div>
    </section>
  );
}
