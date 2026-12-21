'use client';

import Link from 'next/link';
import { useJoinRequests } from '../lib/use-join-request-count';

export function JoinRequestsBanner() {
  const requests = useJoinRequests();
  if (requests.length === 0) return null;
  const bySpace = new Map<string, { name: string; count: number }>();
  for (const r of requests) {
    const entry = bySpace.get(r.spaceId) ?? { name: r.spaceName ?? 'a Space', count: 0 };
    bySpace.set(r.spaceId, { ...entry, count: entry.count + 1 });
  }
  return (
    <div
      role="status"
      style={{
        background: 'var(--color-brand-light)',
        border: '1px solid var(--color-brand-border)',
        borderRadius: 10,
        padding: '12px 16px',
        margin: '12px 0',
        fontSize: 13,
      }}
    >
      <strong>
        {requests.length === 1 ? 'One person is' : `${requests.length} people are`} asking to join a Space.
      </strong>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {[...bySpace.entries()].map(([id, e]) => (
          <li key={id}>
            <Link href={`/spaces/${id}/settings`} style={{ color: 'var(--color-brand)' }}>
              {e.name}: {e.count} waiting
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
