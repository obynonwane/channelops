'use client';

import { useState } from 'react';
import { announcements } from '../lib/api';

type Props = { announcementId: string; channelId: string; onDone: () => void | Promise<void> };

/** Sends one failed delivery again, to its channel only. */
export default function DeliveryRetryButton({ announcementId, channelId, onDone }: Props) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  async function retry() {
    setRunning(true);
    setError('');
    try {
      await announcements.retryDelivery(announcementId, channelId);
      await onDone();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not retry this send. Try again.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <button
        type="button"
        onClick={retry}
        disabled={running}
        title="Send again to this channel only"
        className="text-xs px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50"
      >
        {running ? 'Retrying…' : 'Retry'}
      </button>
      {error && <span style={{ fontSize: 12, color: 'var(--color-error)' }}>{error}</span>}
    </span>
  );
}
