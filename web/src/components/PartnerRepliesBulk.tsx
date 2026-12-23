'use client';

import { useState } from 'react';
import { channels } from '../lib/api';
import { PLATFORM_LABELS } from '../lib/platform';

/** Turns "See partner replies" on or off for every channel of one platform in this Space. */
export default function PartnerRepliesBulk({
  platforms,
  spaceId,
  onDone,
}: {
  platforms: string[];
  spaceId: string;
  onDone: (result: { platform: string; monitor: boolean; changed: number; connectionIds: string[] }) => void;
}) {
  const [platform, setPlatform] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (platforms.length === 0) return null;

  async function run(monitor: boolean) {
    setBusy(true);
    setMessage('');
    try {
      const { changed, connectionIds } = await channels.setRepliesForPlatform({ platform, spaceId, monitor });
      const label = PLATFORM_LABELS[platform] ?? platform;
      setMessage(
        changed === 0
          ? `No ${label} channels changed.`
          : `Partner replies ${monitor ? 'on' : 'off'} for ${changed} ${label} channel${changed === 1 ? '' : 's'}.`,
      );
      onDone({ platform, monitor, changed, connectionIds });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not change partner replies. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 13 }}>
      <span style={{ color: 'var(--color-text-secondary)' }}>See partner replies on all</span>
      <select
        aria-label="Platform for partner replies"
        value={platform}
        onChange={(e) => setPlatform(e.target.value)}
        style={{
          padding: '5px 8px',
          borderRadius: 7,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
          fontSize: 13,
        }}
      >
        <option value="">Choose a platform</option>
        {platforms.map((p) => (
          <option key={p} value={p}>
            {PLATFORM_LABELS[p] ?? p}
          </option>
        ))}
      </select>
      <span style={{ color: 'var(--color-text-secondary)' }}>channels</span>
      <button disabled={!platform || busy} onClick={() => void run(true)} className="btn btn-secondary">
        Turn on
      </button>
      <button disabled={!platform || busy} onClick={() => void run(false)} className="btn btn-secondary">
        Turn off
      </button>
      {message && (
        <span role="status" style={{ color: 'var(--color-text-secondary)' }}>
          {message}
        </span>
      )}
    </div>
  );
}
