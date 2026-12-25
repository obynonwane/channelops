'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { reminders as api, type ReminderConfig } from '../../../lib/api';
import { fmtDate } from '../../../lib/fmt';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';
import { PageContainer } from '../../../components/PageContainer';
import ShowMore from '../../../components/ShowMore';
import { usePagedList } from '../../../lib/use-paged-list';
import { useCanRunActiveSpace } from '../../../lib/use-can-run-space';

const STATUS_BADGE: Record<string, string> = {
  active: 'badge-active',
  paused: 'badge-paused',
  ended: 'badge-ended',
};

const TH: React.CSSProperties = {
  padding: '10px 16px',
  textAlign: 'left',
  fontSize: 11,
  fontWeight: 500,
  color: 'var(--color-text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  background: 'var(--color-surface-subtle)',
};

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <tr key={i} className="table-row">
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: '55%', height: 13 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 48, height: 13 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 56, height: 20, borderRadius: 4 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 72, height: 13 }} />
          </td>
        </tr>
      ))}
    </>
  );
}

function fmtInterval(hours: number): string {
  if (hours % 168 === 0) return `Every ${hours / 168} week${hours / 168 === 1 ? '' : 's'}`;
  if (hours % 24 === 0) return `Every ${hours / 24} day${hours / 24 === 1 ? '' : 's'}`;
  return `Every ${hours}h`;
}

function ReminderRow({ reminder: r }: { reminder: ReminderConfig }) {
  const router = useRouter();
  return (
    <tr
      className="table-row"
      style={{ cursor: 'pointer' }}
      onClick={() => {
        router.push(`/reminders/${r.id}`);
      }}
    >
      <td style={{ padding: '0 16px', fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>
        <span
          style={{
            display: 'block',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: 320,
          }}
        >
          <Link href={`/reminders/${r.id}`} onClick={(e) => e.stopPropagation()} style={{ color: 'inherit' }}>
            {r.title}
          </Link>
        </span>
      </td>
      <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
        {fmtInterval(r.intervalHours)}
      </td>
      <td style={{ padding: '0 16px' }}>
        <span className={`badge ${STATUS_BADGE[r.status] ?? 'badge-ended'}`}>
          <span className="badge-dot" />
          {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
        </span>
      </td>
      <td
        style={{
          padding: '0 16px',
          fontSize: 13,
          color: 'var(--color-text-secondary)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {fmtDate(r.createdAt)}
      </td>
    </tr>
  );
}

function ListEmpty({ filtered }: { filtered: boolean }) {
  if (filtered) return <EmptyState icon={null} message="No reminders match. Clear the search or the status." />;
  return (
    <EmptyState
      icon={
        <svg
          width="32"
          height="32"
          viewBox="0 0 32 32"
          fill="none"
          stroke="var(--color-text-disabled)"
          strokeWidth="1.5"
        >
          <circle cx="16" cy="16" r="13" />
          <path d="M16 9v7l5 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      }
      message="No reminders yet."
      action={
        <Link href="/reminders/new" className="btn btn-primary">
          Create your first reminder
        </Link>
      }
    />
  );
}

const STATUS_FILTERS = [
  ['active', 'Active'],
  ['paused', 'Paused'],
  ['ended', 'Ended'],
] as const;

const SEARCH_WAIT_MS = 250;

function Filters(props: {
  draft: string;
  status: string;
  onDraft: (text: string) => void;
  onStatus: (status: string) => void;
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      <input
        type="search"
        aria-label="Search reminders"
        placeholder="Search by title"
        maxLength={100}
        className="input"
        style={{ maxWidth: 280 }}
        value={props.draft}
        onChange={(e) => props.onDraft(e.target.value)}
      />
      <select
        aria-label="Status"
        className="input"
        style={{ maxWidth: 200 }}
        value={props.status}
        onChange={(e) => props.onStatus(e.target.value)}
      >
        <option value="">All statuses</option>
        {STATUS_FILTERS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

function NewReminderLink() {
  if (!useCanRunActiveSpace()) return null;
  return (
    <Link href="/reminders/new" className="btn btn-primary">
      New reminder
    </Link>
  );
}

export default function RemindersPage() {
  const { activeSpaceId } = useSpace();
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(draft.trim()), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const list = usePagedList<ReminderConfig>(
    async (cursor) => {
      const r = await api.list({ spaceId: activeSpaceId ?? undefined, q, status, cursor });
      return { items: r.reminders, nextCursor: r.nextCursor, total: r.total };
    },
    `${activeSpaceId}|${q}|${status}`,
    Boolean(activeSpaceId),
  );
  const { rows, loading } = list;
  const loadError =
    list.failed && rows.length === 0 ? 'Could not load reminders. Check your connection and refresh.' : '';
  const filtered = q !== '' || status !== '';

  return (
    <PageContainer>
      <PageHeader
        title="Reminders"
        description="Recurring check-ins until every partner confirms."
        action={<NewReminderLink />}
      />

      {loadError && (
        <div
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderRadius: 8,
            background: 'rgba(248,113,113,0.08)',
            border: '1px solid rgba(248,113,113,0.2)',
            fontSize: 13,
            color: '#f87171',
          }}
        >
          {loadError}
        </div>
      )}

      <Filters draft={draft} status={status} onDraft={setDraft} onStatus={setStatus} />

      <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && rows.length === 0 && !loadError ? (
          <ListEmpty filtered={filtered} />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                {['Title', 'Interval', 'Status', 'Created'].map((h) => (
                  <th key={h} style={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{loading ? <SkeletonRows /> : rows.map((r) => <ReminderRow key={r.id} reminder={r} />)}</tbody>
          </table>
        )}
        <ShowMore
          shown={rows.length}
          total={list.total}
          hasMore={list.hasMore}
          loading={list.loadingMore}
          failed={list.failed && rows.length > 0}
          noun="reminders"
          onMore={() => void list.loadMore()}
          onRetry={() => void list.retry()}
        />
      </div>
    </PageContainer>
  );
}
