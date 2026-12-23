'use client';

import { useState } from 'react';
import { announcements as announcementsApi } from '../../../../lib/api';

type Props = {
  id: string;
  disabled: boolean;
  title: string | undefined;
  onStopped: () => void;
  onEdit: () => void;
};

export function ScheduledActions({ id, disabled, title, onStopped, onEdit }: Props) {
  const [busy, setBusy] = useState<'stop' | 'edit' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  async function run(kind: 'stop' | 'edit') {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'stop') {
        await announcementsApi.cancel(id);
        onStopped();
      } else {
        await announcementsApi.unschedule(id);
        onEdit();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.');
      setBusy(null);
    }
  }

  if (confirming) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">This message will not be sent.</span>
        <button
          onClick={() => run('stop')}
          disabled={busy !== null}
          className="text-sm px-4 py-2 rounded-lg text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
          style={{ border: '1px solid var(--color-border)' }}
        >
          {busy === 'stop' ? 'Stopping…' : 'Yes, stop sending'}
        </button>
        <button
          onClick={() => setConfirming(false)}
          disabled={busy !== null}
          className="text-sm px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
        >
          Keep it scheduled
        </button>
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    );
  }

  return (
    <>
      <button
        onClick={() => run('edit')}
        disabled={busy !== null || disabled}
        title={title ?? 'Takes it back to a draft. You send it again when it is ready.'}
        className="text-sm px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {busy === 'edit' ? 'Opening…' : 'Edit'}
      </button>
      <button
        onClick={() => setConfirming(true)}
        disabled={busy !== null || disabled}
        title={title}
        className="text-sm px-4 py-2 rounded-lg text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
        style={{ border: '1px solid var(--color-border)' }}
      >
        Stop sending
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </>
  );
}
