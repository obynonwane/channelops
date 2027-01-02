'use client';

import { useState } from 'react';

type Props = { busy: boolean; error: string; onCancel: () => void; onAccept: () => void };

const POINTS = [
  'This uses a normal WhatsApp account on a phone, not the official WhatsApp Business service. WhatsApp’s rules do not allow it, so WhatsApp can limit or ban the number at any time, without warning.',
  'Use a number you can afford to lose. Do not use your own personal number.',
  'Messages go to groups and channels only, never to a single person. ChannelOps sends slowly and inside daily limits to lower the risk. It cannot remove it.',
  'Photos, videos, audio, documents and link cards go out from the same number. Sending many files, or the same file again and again, raises the risk, so send them sparingly.',
  'You can unlink the phone at any time from this page.',
];

export function RiskNotice({ busy, error, onCancel, onAccept }: Props) {
  const [agreed, setAgreed] = useState(false);
  return (
    <>
      <h2 className="text-lg font-bold mb-1">Before you link a phone</h2>
      <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
        Please read this. Linking a phone works well for many teams, but it carries a risk the official route does not.
      </p>
      <ul
        className="rounded-xl p-4 mb-4 space-y-3 text-sm"
        style={{
          background: 'var(--color-warning-light)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-text)',
        }}
      >
        {POINTS.map((p) => (
          <li key={p} className="flex gap-3">
            <span
              aria-hidden
              className="mt-2 w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: 'var(--color-warning)' }}
            />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <label className="flex items-start gap-3 text-sm mb-5 cursor-pointer">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]"
        />
        <span>I understand the risk and I want to link a phone.</span>
      </label>
      {error && (
        <p role="alert" className="text-sm mb-3" style={{ color: 'var(--color-error)' }}>
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-2 rounded-lg text-sm border border-slate-300 hover:bg-slate-100 transition-colors"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!agreed || busy}
          onClick={onAccept}
          className="flex-1 primary-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'One moment…' : 'Continue'}
        </button>
      </div>
    </>
  );
}
