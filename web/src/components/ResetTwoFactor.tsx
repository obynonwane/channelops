'use client';

import { useState } from 'react';
import { team } from '../lib/api';

const linkStyle = {
  fontSize: 12,
  color: 'var(--color-text-secondary)',
  background: 'none',
  border: 'none',
  padding: 0,
};

export function ResetTwoFactor({ userId, name }: { userId: string; name: string }) {
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);

  async function reset() {
    setAsking(false);
    setMessage('');
    try {
      await team.resetTwoFactor(userId);
      setMessage('Reset. They will set it up again the next time they sign in.');
      setDone(true);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not reset two-factor sign-in.');
    }
  }

  if (done) return <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{message}</span>;
  if (asking) {
    return (
      <span style={{ fontSize: 12 }}>
        Reset two-factor sign-in for {name}? They will be signed out.{' '}
        <button onClick={reset} style={{ ...linkStyle, color: 'var(--color-error)', cursor: 'pointer' }}>
          Yes, reset
        </button>{' '}
        <button onClick={() => setAsking(false)} style={{ ...linkStyle, cursor: 'pointer' }}>
          Cancel
        </button>
      </span>
    );
  }
  return (
    <span style={{ fontSize: 12 }}>
      {message && <span style={{ color: 'var(--color-error)', marginRight: 8 }}>{message}</span>}
      <button onClick={() => setAsking(true)} style={{ ...linkStyle, cursor: 'pointer' }}>
        Reset two-factor
      </button>
    </span>
  );
}
