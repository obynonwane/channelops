'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { announcements, conversations } from '../lib/api';
import { pickNeedsYou, type NeedsYouItem } from '../lib/needs-you';

const MAX_SHOWN = 5;

function Row({ item }: { item: NeedsYouItem }) {
  return (
    <Link
      href={item.href}
      className="flex items-center gap-3 no-underline"
      style={{
        minHeight: 56,
        padding: '10px 14px',
        borderTop: '1px solid var(--color-border)',
        color: 'var(--color-text)',
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span
          style={{
            display: 'block',
            fontSize: 14,
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {item.title}
        </span>
        <span
          style={{
            display: 'block',
            fontSize: 12,
            color: 'var(--color-text-secondary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {item.detail}
        </span>
      </span>
      <span
        style={{
          flexShrink: 0,
          fontSize: 12,
          fontWeight: 600,
          padding: '8px 14px',
          borderRadius: 8,
          background: 'var(--color-brand-light)',
          color: 'var(--color-brand)',
        }}
      >
        {item.kind === 'approval' ? 'Review' : 'Reply'}
      </span>
    </Link>
  );
}

export default function NeedsYou({ spaceId }: { spaceId: string }) {
  const [items, setItems] = useState<NeedsYouItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([
      announcements.list({ spaceId, status: 'pending_approval', limit: 100 }),
      conversations.list({ status: 'open', spaceId, limit: 100 }),
    ])
      .then(([a, c]) => {
        if (live) setItems(pickNeedsYou(a.announcements, c.conversations));
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [spaceId]);

  const shown = items ? items.slice(0, MAX_SHOWN) : [];
  const more = items ? items.length - shown.length : 0;

  return (
    <section
      className="md:hidden"
      aria-label="Needs you"
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        marginBottom: 20,
        overflow: 'hidden',
      }}
    >
      <h2 style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', padding: '12px 14px' }}>Needs you</h2>
      {failed ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', padding: '0 14px 14px' }}>
          We could not load this just now. Reload the page to try again.
        </p>
      ) : items === null ? (
        <div className="skeleton" style={{ height: 56, margin: '0 14px 14px' }} />
      ) : items.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', padding: '0 14px 14px' }}>
          Nothing needs you right now.
        </p>
      ) : (
        <>
          {shown.map((item) => (
            <Row key={`${item.kind}-${item.id}`} item={item} />
          ))}
          {more > 0 && (
            <Link
              href="/announcements"
              className="flex items-center justify-center no-underline"
              style={{
                minHeight: 44,
                borderTop: '1px solid var(--color-border)',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--color-brand)',
              }}
            >
              See {more} more
            </Link>
          )}
        </>
      )}
    </section>
  );
}
