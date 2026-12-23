'use client';

import { useEffect, useState } from 'react';
import { channels as channelsApi, partners as partnersApi } from '../lib/api';
import { PLATFORM_LABELS } from '../lib/platform';

type Option = { id: string; name: string; platform: string };

/** "Link a channel": this Space's channels that no partner has yet. Linking and unlinking go through the channel itself. */
export function LinkChannel({ partnerId, onChanged }: { partnerId: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const timer = setTimeout(() => {
      partnersApi
        .linkableChannels(partnerId, { q: q.trim() || undefined })
        .then((r) => {
          setOptions(r.channels);
          setNext(r.nextCursor);
          setError('');
        })
        .catch(() => setError('We could not load your channels. Try again.'))
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(timer);
  }, [open, q, partnerId]);

  async function more() {
    if (!next) return;
    try {
      const r = await partnersApi.linkableChannels(partnerId, { q: q.trim() || undefined, cursor: next });
      setOptions((o) => [...o, ...r.channels]);
      setNext(r.nextCursor);
    } catch {
      setError('We could not load more channels. Try again.');
    }
  }

  async function link(id: string) {
    setError('');
    try {
      await channelsApi.update(id, { partnerId });
      setOpen(false);
      setQ('');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not link this channel. Try again.');
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)} style={{ marginTop: 12 }}>
        Link a channel
      </button>
    );
  }

  return (
    <div
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 10,
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <input
          aria-label="Search channels"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search channels in this Space"
          style={{
            flex: 1,
            padding: '8px 10px',
            borderRadius: 7,
            fontSize: 14,
            background: 'var(--color-surface-subtle)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text)',
          }}
        />
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {error && <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-error)' }}>{error}</p>}
      {!loading && options.length === 0 && !error && (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
          No channels left to link in this Space. Every channel here already has a partner.
        </p>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {options.map((o) => (
          <li key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
            <span style={{ flex: 1 }}>{o.name}</span>
            <span style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>
              {PLATFORM_LABELS[o.platform] ?? o.platform}
            </span>
            <button type="button" className="btn btn-secondary" onClick={() => void link(o.id)}>
              Link
            </button>
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" className="btn btn-secondary" onClick={() => void more()} style={{ marginTop: 8 }}>
          Show more
        </button>
      )}
    </div>
  );
}
