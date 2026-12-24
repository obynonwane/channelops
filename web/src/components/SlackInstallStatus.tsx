import type { ReactNode } from 'react';

type Tone = 'wait' | 'done' | 'problem';

const BORDER: Record<Tone, string> = {
  wait: 'var(--color-border)',
  done: '#BBF7D0',
  problem: '#FECACA',
};

export function SlackInstallStatus({ tone, title, children }: { tone: Tone; title: string; children?: ReactNode }) {
  return (
    <main className="min-h-screen flex items-center justify-center px-4" style={{ background: 'var(--color-bg)' }}>
      <div
        className="w-full max-w-md rounded-xl p-8 text-center"
        style={{ background: 'var(--color-surface)', border: `1px solid ${BORDER[tone]}` }}
        role={tone === 'problem' ? 'alert' : 'status'}
      >
        <h1 className="text-lg font-semibold mb-2" style={{ color: 'var(--color-text)' }}>
          {title}
        </h1>
        <div className="text-sm text-slate-600 leading-relaxed space-y-2">{children}</div>
      </div>
    </main>
  );
}
