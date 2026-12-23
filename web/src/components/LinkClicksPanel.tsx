'use client';

import { useEffect, useState } from 'react';
import { announcements } from '../lib/api';

type Row = { url: string; clicks: number; lastClickedAt: string | null };

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function byLink(links: { originalUrl: string; clickCount: number; lastClickedAt: string | null }[]): Row[] {
  const rows = new Map<string, Row>();
  for (const l of links) {
    const row = rows.get(l.originalUrl) ?? { url: l.originalUrl, clicks: 0, lastClickedAt: null };
    row.clicks += l.clickCount;
    if (l.lastClickedAt && (!row.lastClickedAt || l.lastClickedAt > row.lastClickedAt))
      row.lastClickedAt = l.lastClickedAt;
    rows.set(l.originalUrl, row);
  }
  return [...rows.values()].sort((a, b) => b.clicks - a.clicks);
}

/** How often each link in a sent message was opened. Shown only when the message had links. */
export default function LinkClicksPanel({ announcementId }: { announcementId: string }) {
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    let live = true;
    announcements
      .linkStats(announcementId)
      .then((r) => {
        if (live) setRows(byLink(r.links));
      })
      .catch(() => {
        if (live) setRows([]);
      });
    return () => {
      live = false;
    };
  }, [announcementId]);

  if (rows.length === 0) return null;
  return (
    <section style={{ marginBottom: 32 }}>
      <h2
        style={{
          fontSize: 13,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          color: 'var(--color-text-secondary)',
          marginBottom: 12,
        }}
      >
        Link clicks
      </h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {rows.map((r) => (
          <li
            key={r.url}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 16px',
              borderRadius: 10,
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              fontSize: 13,
            }}
          >
            <span style={{ color: 'var(--color-text)', overflowWrap: 'anywhere' }}>{r.url}</span>
            <span style={{ color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
              {r.clicks === 1 ? '1 click' : `${r.clicks} clicks`}
              {r.lastClickedAt ? `, last ${when(r.lastClickedAt)}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
