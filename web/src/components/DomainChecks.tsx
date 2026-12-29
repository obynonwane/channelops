'use client';

import type { DomainCheck } from '../lib/api';

const MARK: Record<DomainCheck['state'], { symbol: string; color: string; label: string }> = {
  ready: { symbol: '✓', color: '#16a34a', label: 'Ready' },
  pending: { symbol: '⏳', color: '#d97706', label: 'Not yet' },
  warning: { symbol: '!', color: '#d97706', label: 'Worth fixing' },
  unknown: { symbol: '?', color: 'var(--color-text-secondary)', label: 'Could not check' },
};

/** What a sending domain still needs, in plain words. A warning never stops sending. */
export function DomainChecks({ checks }: { checks?: DomainCheck[] | undefined }) {
  if (!checks?.length) return null;
  return (
    <div style={{ marginTop: 16 }}>
      <p style={{ fontWeight: 700, fontSize: 14, margin: '0 0 8px' }}>Is this domain ready?</p>
      {checks.map((c) => {
        const mark = MARK[c.state];
        return (
          <div
            key={c.key}
            style={{
              padding: '10px 14px',
              marginBottom: 8,
              borderRadius: 8,
              background: 'var(--color-surface-subtle)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
              <span aria-hidden style={{ color: mark.color, fontWeight: 700 }}>
                {mark.symbol}
              </span>
              <span style={{ fontWeight: 600, fontSize: 13 }}>{c.title}</span>
              <span style={{ fontSize: 11, color: mark.color }}>{mark.label}</span>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', margin: '4px 0 0 20px' }}>{c.detail}</p>
            {c.record && (
              <code
                style={{
                  display: 'block',
                  fontSize: 12,
                  margin: '6px 0 0 20px',
                  padding: '4px 8px',
                  borderRadius: 4,
                  background: 'var(--color-surface)',
                  wordBreak: 'break-all',
                }}
              >
                {c.record.type} {c.record.name} {c.record.value}
              </code>
            )}
          </div>
        );
      })}
    </div>
  );
}
