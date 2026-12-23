'use client';

import { useState } from 'react';
import { channels as channelsApi } from '../lib/api';

type Env = 'live' | 'test';

/** The Live or Test badge of a channel. It opens a one-item menu that switches the channel. */
export function ChannelEnvControl({
  channelId,
  env,
  onChanged,
}: {
  channelId: string;
  env: string;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isTest = env === 'test';
  const target: Env = isTest ? 'live' : 'test';

  async function change() {
    setBusy(true);
    setError('');
    try {
      await channelsApi.update(channelId, { env: target });
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not change this channel. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${isTest ? 'Test' : 'Live'} channel. Change`}
        onClick={() => setOpen((v) => !v)}
        className={`badge ${isTest ? 'badge-test' : 'badge-live'}`}
        style={{ cursor: 'pointer', border: 'none' }}
      >
        <span className="badge-dot" />
        {isTest ? 'Test' : 'Live'} ▾
      </button>
      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            zIndex: 10,
            top: '100%',
            left: 0,
            marginTop: 4,
            width: 220,
            padding: 4,
            borderRadius: 8,
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => void change()}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '8px 10px',
              fontSize: 13,
              background: 'none',
              border: 'none',
              cursor: busy ? 'not-allowed' : 'pointer',
              color: 'var(--color-text)',
            }}
          >
            {busy ? 'Saving…' : isTest ? 'Make this a live channel' : 'Make this a test channel'}
          </button>
          {error && (
            <div role="alert" style={{ padding: '4px 10px 6px', fontSize: 12, color: 'var(--color-error)' }}>
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
