'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { channels as channelsApi } from '../lib/api';

function useDismiss(open: boolean, root: RefObject<HTMLDivElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
    };
  }, [open, root, close]);
}

const itemStyle = {
  width: '100%',
  textAlign: 'left' as const,
  padding: '8px 10px',
  fontSize: 13,
  background: 'none',
  border: 'none',
  color: 'var(--color-text)',
};

function EnvMenu({
  isTest,
  at,
  busy,
  error,
  onChange,
}: {
  isTest: boolean;
  at: { top: number; left: number };
  busy: boolean;
  error: string;
  onChange: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const asking = !isTest && !confirming;
  return (
    <div
      role="menu"
      style={{
        position: 'fixed',
        zIndex: 50,
        top: at.top,
        left: at.left,
        width: 240,
        padding: 4,
        borderRadius: 8,
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      {!isTest && confirming && (
        <p style={{ margin: 0, padding: '6px 10px', fontSize: 12, color: 'var(--color-text-secondary)' }}>
          Real announcements, including scheduled ones, will no longer reach this channel.
        </p>
      )}
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        onClick={asking ? () => setConfirming(true) : onChange}
        style={{ ...itemStyle, cursor: busy ? 'not-allowed' : 'pointer' }}
      >
        {busy
          ? 'Saving…'
          : asking
            ? 'Make this a test channel'
            : isTest
              ? 'Make this a live channel'
              : 'Yes, make it a test channel'}
      </button>
      {error && (
        <div role="alert" style={{ padding: '4px 10px 6px', fontSize: 12, color: 'var(--color-error)' }}>
          {error}
        </div>
      )}
    </div>
  );
}

/** The Live or Test badge of a channel. People who can change it get a menu; others see the plain badge. */
export function ChannelEnvControl({
  channelId,
  env,
  canChange,
  onChanged,
}: {
  channelId: string;
  env: string;
  canChange: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [at, setAt] = useState({ top: 0, left: 0 });
  const root = useRef<HTMLDivElement>(null);
  const isTest = env === 'test';
  const badge = `badge ${isTest ? 'badge-test' : 'badge-live'}`;
  useDismiss(open, root, () => setOpen(false));

  async function change() {
    setBusy(true);
    setError('');
    try {
      await channelsApi.update(channelId, { env: isTest ? 'live' : 'test' });
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not change this channel. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function toggle(button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    setAt({ top: rect.bottom + 4, left: rect.left });
    setError('');
    setOpen((v) => !v);
  }

  if (!canChange) {
    return (
      <span className={badge}>
        <span className="badge-dot" />
        {isTest ? 'Test' : 'Live'}
      </span>
    );
  }

  return (
    <div ref={root} style={{ display: 'inline-block' }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${isTest ? 'Test' : 'Live'} channel. Change`}
        onClick={(e) => toggle(e.currentTarget)}
        className={badge}
        style={{ cursor: 'pointer', border: 'none' }}
      >
        <span className="badge-dot" />
        {isTest ? 'Test' : 'Live'} ▾
      </button>
      {open && <EnvMenu isTest={isTest} at={at} busy={busy} error={error} onChange={() => void change()} />}
    </div>
  );
}
