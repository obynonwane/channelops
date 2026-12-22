import { useEffect, useRef } from 'react';
import type { SendConflict } from '../lib/api';

function reason(c: SendConflict): { title: string; text: string } {
  if (c.volumeAnomaly) {
    return {
      title: 'More sends than usual today',
      text: `You have sent to ${c.currentDayCount ?? 0} channels in the last 24 hours. Your usual is about ${c.dailyAverage ?? 0} a day.`,
    };
  }
  if (c.conflictId) {
    return { title: 'Send this again?', text: 'A message with the same title went out in the last 30 minutes.' };
  }
  return { title: 'Please confirm', text: 'This send needs your confirmation before it goes out.' };
}

export function SendConfirmation({
  conflict,
  onCancel,
  onConfirm,
}: {
  conflict: SendConflict;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { title, text } = reason(conflict);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="alertdialog"
      aria-label={title}
      style={{
        border: '1px solid var(--color-border)',
        background: 'var(--color-surface)',
        borderRadius: 10,
        padding: 16,
        marginBottom: 12,
      }}
    >
      <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>{title}</p>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-text-secondary)' }}>{text}</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-primary" onClick={onConfirm}>
          Send anyway
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
