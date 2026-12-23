'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { campaigns as campaignsApi } from '../lib/api';

type Option = { id: string; name: string; status: string };

/** Optional "Campaign" choice for the composer: the campaigns of one Space. A choice from another Space is cleared. */
export default function CampaignChoice({
  spaceId,
  value,
  onChange,
}: {
  spaceId: string;
  value: string;
  onChange: (campaignId: string) => void;
}) {
  const [options, setOptions] = useState<Option[] | null>(null);

  useEffect(() => {
    if (!spaceId) return;
    let stale = false;
    setOptions(null);
    campaignsApi
      .list(spaceId, { limit: 100 })
      .then(async (r) => {
        const found: Option[] = [...r.campaigns];
        if (value && !found.some((c) => c.id === value)) {
          const own = r.nextCursor
            ? await campaignsApi
                .get(value)
                .then((d) => d.campaign)
                .catch(() => null)
            : null;
          if (own && own.spaceId === spaceId) found.push(own);
          else onChange('');
        }
        if (!stale) setOptions(found);
      })
      .catch(() => {
        if (!stale) setOptions([]);
      });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the Space's campaigns when the Space changes
  }, [spaceId]);

  if (options === null) return null;
  const open = options.filter((c) => c.id === value || c.status === 'draft' || c.status === 'active');
  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    color: 'var(--color-text-secondary)',
    marginBottom: 6,
  };

  return (
    <div style={{ marginBottom: 24 }}>
      <label htmlFor="campaign-choice" style={labelStyle}>
        Campaign <span style={{ textTransform: 'none', fontWeight: 400, letterSpacing: 0 }}>(optional)</span>
      </label>
      {open.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
          No campaigns in this Space yet.{' '}
          <Link href="/campaigns" style={{ color: 'var(--color-brand)' }}>
            Create one
          </Link>
        </p>
      ) : (
        <select
          id="campaign-choice"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: '100%',
            padding: '10px 12px',
            border: '1.5px solid var(--color-border)',
            borderRadius: 9,
            fontSize: 14,
            color: 'var(--color-text)',
            background: 'var(--color-surface)',
          }}
        >
          <option value="">Not in a campaign</option>
          {open.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
