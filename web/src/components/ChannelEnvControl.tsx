'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { channels as channelsApi } from '../lib/api';
import AudiencePicker from './AudiencePicker';

function useDismiss(open: boolean, root: RefObject<HTMLDivElement | null>, close: () => void, closeOnScroll: boolean) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    if (closeOnScroll) window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
    };
  }, [open, root, close, closeOnScroll]);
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

type MenuProps = {
  isTest: boolean;
  needsAudience: boolean;
  names: string[];
  onNamesChange: (names: string[]) => void;
  at: { top: number; left: number };
  busy: boolean;
  error: string;
  onChange: () => void;
};

const noteStyle = { margin: 0, padding: '6px 10px', fontSize: 12, color: 'var(--color-text-secondary)' };

function MenuItem({ busy, onClick, children }: { busy: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={busy}
      onClick={onClick}
      style={{ ...itemStyle, cursor: busy ? 'not-allowed' : 'pointer' }}
    >
      {busy ? 'Saving…' : children}
    </button>
  );
}

function MakeTest({ busy, onChange }: Pick<MenuProps, 'busy' | 'onChange'>) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      {confirming && (
        <p style={noteStyle}>Real announcements, including scheduled ones, will no longer reach this channel.</p>
      )}
      <MenuItem busy={busy} onClick={confirming ? onChange : () => setConfirming(true)}>
        {confirming ? 'Yes, make it a test channel' : 'Make this a test channel'}
      </MenuItem>
    </>
  );
}

function MakeLiveWithAudience({
  names,
  onNamesChange,
  busy,
  onChange,
}: Omit<MenuProps, 'at' | 'error' | 'isTest' | 'needsAudience'>) {
  const [choosing, setChoosing] = useState(false);
  if (!choosing) {
    return (
      <MenuItem busy={busy} onClick={() => setChoosing(true)}>
        Make this a live channel
      </MenuItem>
    );
  }
  return (
    <div style={{ padding: '6px 10px' }}>
      <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--color-text-secondary)' }}>
        Pick an audience before making this channel live.
      </p>
      <AudiencePicker value={names} onChange={onNamesChange} />
      <button
        type="button"
        disabled={busy || names.length === 0}
        onClick={onChange}
        className="primary-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50"
        style={{ marginTop: 8 }}
      >
        {busy ? 'Saving…' : 'Make it live'}
      </button>
    </div>
  );
}

function EnvMenu(props: MenuProps) {
  const { isTest, needsAudience, at, busy, error, onChange } = props;
  const withAudience = isTest && needsAudience;
  return (
    <div
      role="menu"
      style={{
        position: 'fixed',
        zIndex: 50,
        top: at.top,
        left: at.left,
        width: withAudience ? 320 : 240,
        padding: 4,
        borderRadius: 8,
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      {!isTest && <MakeTest busy={busy} onChange={onChange} />}
      {withAudience && (
        <MakeLiveWithAudience names={props.names} onNamesChange={props.onNamesChange} busy={busy} onChange={onChange} />
      )}
      {isTest && !needsAudience && (
        <MenuItem busy={busy} onClick={onChange}>
          Make this a live channel
        </MenuItem>
      )}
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
  hasAudience = true,
  onChanged,
}: {
  channelId: string;
  env: string;
  canChange: boolean;
  hasAudience?: boolean;
  onChanged: () => void;
}) {
  const [names, setNames] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [at, setAt] = useState({ top: 0, left: 0 });
  const root = useRef<HTMLDivElement>(null);
  const isTest = env === 'test';
  const badge = `badge ${isTest ? 'badge-test' : 'badge-live'}`;
  useDismiss(open, root, () => setOpen(false), !(isTest && !hasAudience));

  async function change() {
    setBusy(true);
    setError('');
    try {
      await channelsApi.update(channelId, {
        env: isTest ? 'live' : 'test',
        ...(isTest && !hasAudience && { audiences: names }),
      });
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
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 336));
    const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 300));
    setAt({ top, left });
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
      {open && (
        <EnvMenu
          isTest={isTest}
          needsAudience={!hasAudience}
          names={names}
          onNamesChange={setNames}
          at={at}
          busy={busy}
          error={error}
          onChange={() => void change()}
        />
      )}
    </div>
  );
}
