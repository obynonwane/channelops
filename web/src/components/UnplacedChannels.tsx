'use client';

import { useCallback, useEffect, useState } from 'react';
import { channels as channelsApi, type Channel, type Space } from '../lib/api';

export function UnplacedChannels({
  spaces,
  defaultSpaceId,
  onMoved,
}: {
  spaces: Space[];
  defaultSpaceId: string | null;
  onMoved: () => void;
}) {
  const fallbackId = spaces.find((s) => s.id === defaultSpaceId)?.id ?? spaces[0]?.id;
  const [rows, setRows] = useState<Channel[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [audienceText, setAudienceText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    channelsApi
      .unplaced()
      .then((r) => setRows(r.channels))
      .catch(() => setRows([]));
  }, []);

  useEffect(load, [load]);

  async function move(channelId: string) {
    const spaceId = choice[channelId] ?? fallbackId;
    if (!spaceId) return;
    const names = (audienceText[channelId] ?? '')
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);
    setBusy(channelId);
    setError('');
    try {
      await channelsApi.assign(channelId, spaceId, names);
      load();
      onMoved();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'That did not work. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  if (rows.length === 0) return null;

  return (
    <div
      style={{
        marginBottom: 20,
        padding: '14px 16px',
        borderRadius: 8,
        background: 'var(--color-warning-light)',
        border: '1px solid var(--color-border)',
        fontSize: 13,
      }}
    >
      <p style={{ margin: 0, fontWeight: 600 }}>These channels are not in a space yet, so no space can send to them.</p>
      <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 8 }}>
        {rows.map((ch) => (
          <li key={ch.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ minWidth: 140, fontWeight: 500 }}>{ch.name}</span>
            <select
              aria-label={`Space for ${ch.name}`}
              value={choice[ch.id] ?? fallbackId ?? ''}
              onChange={(e) => setChoice((prev) => ({ ...prev, [ch.id]: e.target.value }))}
              style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--color-border)', fontSize: 13 }}
            >
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {ch.env === 'live' && (
              <input
                aria-label={`Audience for ${ch.name}`}
                placeholder="Audience, e.g. Partners"
                value={audienceText[ch.id] ?? ''}
                onChange={(e) => setAudienceText((prev) => ({ ...prev, [ch.id]: e.target.value }))}
                style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--color-border)', fontSize: 13 }}
              />
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy === ch.id}
              onClick={() => void move(ch.id)}
              aria-label={`Add ${ch.name} to the space`}
            >
              {busy === ch.id ? 'Adding…' : 'Add to space'}
            </button>
          </li>
        ))}
      </ul>
      {error && <p style={{ margin: '8px 0 0', color: 'var(--color-error)' }}>{error}</p>}
    </div>
  );
}
