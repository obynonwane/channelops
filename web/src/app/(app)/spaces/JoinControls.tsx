'use client';

import type { DirectorySpace } from '../../../lib/api';
import { spaceAction } from '../../../lib/choose-space';

const base = { padding: '6px 14px', fontSize: 13, fontWeight: 600, borderRadius: 6, cursor: 'pointer' } as const;
const filled = { ...base, border: 'none', background: 'var(--color-brand-ink)', color: '#fff' } as const;
const outlined = {
  ...base,
  border: '1px solid var(--color-border)',
  background: 'transparent',
  color: 'var(--color-text-secondary)',
} as const;
const note = { fontSize: 12, color: 'var(--color-text-secondary)' } as const;

type Props = {
  space: DirectorySpace;
  canJoin: boolean;
  busy: boolean;
  onJoin: () => void;
  onAsk: () => void;
  onWithdraw: () => void;
};

export function JoinControls({ space, canJoin, busy, onJoin, onAsk, onWithdraw }: Props) {
  if (canJoin) {
    return (
      <button onClick={onJoin} disabled={busy} style={filled}>
        {busy ? '…' : 'Join'}
      </button>
    );
  }
  const action = spaceAction(space, Date.now());
  if (action === 'waiting' || action === 'resend') {
    return (
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={note}>Request sent</span>
        {action === 'resend' && (
          <button onClick={onAsk} disabled={busy} style={outlined}>
            {busy ? '…' : 'Send again'}
          </button>
        )}
        <button onClick={onWithdraw} disabled={busy} style={outlined}>
          {busy ? '…' : 'Withdraw'}
        </button>
      </div>
    );
  }
  return (
    <button onClick={onAsk} disabled={busy} style={outlined}>
      {busy ? '…' : 'Ask to join'}
    </button>
  );
}
