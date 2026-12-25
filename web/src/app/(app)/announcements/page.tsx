'use client';

import { OnlyIfCanRun } from '../../../components/OnlyIfCanRun';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { announcements as api, type Announcement } from '../../../lib/api';
import { fmtDate } from '../../../lib/fmt';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';
import { DiscoveryBanner } from '../../../components/DiscoveryBanner';
import { PageContainer } from '../../../components/PageContainer';
import ShowMore from '../../../components/ShowMore';
import { usePagedList } from '../../../lib/use-paged-list';

const STATUS_BADGE: Record<string, string> = {
  draft: 'badge-draft',
  pending_approval: 'badge-pending',
  scheduled: 'badge-scheduled',
  sending: 'badge-pending',
  sent: 'badge-sent',
  failed: 'badge-failed',
  cancelled: 'badge-cancelled',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  scheduled: 'Scheduled',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Failed',
  cancelled: 'Cancelled',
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
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i} className="table-row">
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: '60%', height: 13 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 64, height: 20, borderRadius: 4 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 80, height: 13 }} />
          </td>
        </tr>
      ))}
    </>
  );
}

/** "3 of 4 channels" when some did not arrive, "3 channels" when all did. */
function channelsText(row: Announcement): string {
  const delivered = row.deliveredCount ?? 0;
  const targeted = row.targetedCount ?? delivered;
  const word = targeted === 1 ? 'channel' : 'channels';
  return targeted > delivered ? `${delivered} of ${targeted} ${word}` : `${delivered} ${word}`;
}

function DeliveryLine({ row }: { row: Announcement }) {
  if (row.status !== 'sent' || typeof row.deliveredCount !== 'number') return null;
  const confirmed = row.confirmedCount ?? 0;
  return (
    <span className="block sm:hidden" style={{ fontSize: 12, fontWeight: 400, color: 'var(--color-text-secondary)' }}>
      {channelsText(row)}
      {confirmed > 0 ? ` · ${confirmed} confirmed` : ''}
    </span>
  );
}

function AnnouncementRow({ row }: { row: Announcement }) {
  const router = useRouter();
  return (
    <tr
      className="table-row"
      style={{ cursor: 'pointer' }}
      onClick={() => {
        router.push(`/announcements/${row.id}`);
      }}
    >
      <td
        className="max-w-[170px] sm:max-w-[360px]"
        style={{ padding: '0 16px', fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}
      >
        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <Link href={`/announcements/${row.id}`} onClick={(e) => e.stopPropagation()} style={{ color: 'inherit' }}>
            {row.title}
          </Link>
        </span>
        <DeliveryLine row={row} />
      </td>
      <td style={{ padding: '0 16px' }}>
        <span className={`badge ${STATUS_BADGE[row.status] ?? 'badge-draft'}`}>
          <span className="badge-dot" />
          {STATUS_LABEL[row.status] ?? row.status}
        </span>
      </td>
      <td
        className="hidden sm:table-cell"
        style={{
          padding: '0 16px',
          fontSize: 12,
          color: 'var(--color-text-secondary)',
          whiteSpace: 'nowrap',
        }}
      >
        {row.status === 'sent' && typeof row.deliveredCount === 'number' ? (
          <span>
            {channelsText(row)}
            {(row.confirmedCount ?? 0) > 0 && (
              <span style={{ color: 'var(--color-brand)', marginLeft: 6 }}>· {row.confirmedCount} confirmed</span>
            )}
          </span>
        ) : (
          '—'
        )}
      </td>
      <td
        className="hidden sm:table-cell"
        style={{
          padding: '0 16px',
          fontSize: 13,
          color: 'var(--color-text-secondary)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {fmtDate(row.createdAt)}
      </td>
    </tr>
  );
}

function ListEmpty({ filtered }: { filtered: boolean }) {
  if (filtered) return <EmptyState icon={null} message="No announcements match. Clear the search or the status." />;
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
          <path d="M4 8h24M4 16h16M4 24h10" strokeLinecap="round" />
          <path d="M26 20l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      }
      message="No announcements yet."
      action={
        <Link href="/announcements/new" className="btn btn-primary">
          Compose your first announcement
        </Link>
      }
    />
  );
}

const STATUS_FILTERS = ['draft', 'pending_approval', 'scheduled', 'sending', 'sent', 'failed', 'cancelled'] as const;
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
        aria-label="Search announcements"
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
        {STATUS_FILTERS.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function AnnouncementsPage() {
  const { activeSpaceId } = useSpace();
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(draft.trim()), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const list = usePagedList<Announcement>(
    async (cursor) => {
      const r = await api.list({ spaceId: activeSpaceId ?? undefined, q, status, cursor });
      return { items: r.announcements, nextCursor: r.nextCursor, total: r.total };
    },
    `${activeSpaceId}|${q}|${status}`,
    Boolean(activeSpaceId),
  );
  const { rows, loading } = list;
  const filtered = q !== '' || status !== '';

  const hasSent = rows.some((r) => r.status === 'sent');

  return (
    <PageContainer>
      {hasSent && (
        <OnlyIfCanRun>
          <DiscoveryBanner
            id="discovery-reminders"
            icon="⏰"
            title="Need partners to confirm they've read this?"
            description="Create a Reminder and ChannelOps re-sends until everyone confirms — no manual follow-up."
            ctaLabel="Create a reminder"
            ctaHref="/reminders/new"
          />
        </OnlyIfCanRun>
      )}
      <PageHeader
        title="Announcements"
        description="Messages sent to your partner channels."
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/announcements/templates" className="btn">
              Templates
            </Link>
            <Link href="/announcements/new" className="btn btn-primary">
              Compose
            </Link>
          </div>
        }
      />

      <Filters draft={draft} status={status} onDraft={setDraft} onStatus={setStatus} />

      <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && !list.failed && rows.length === 0 ? (
          <ListEmpty filtered={filtered} />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                {['Title', 'Status', 'Delivery', 'Created'].map((h) => (
                  <th
                    key={h}
                    style={TH}
                    className={h === 'Delivery' || h === 'Created' ? 'hidden sm:table-cell' : undefined}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{loading ? <SkeletonRows /> : rows.map((r) => <AnnouncementRow key={r.id} row={r} />)}</tbody>
          </table>
        )}
        <ShowMore
          shown={rows.length}
          total={list.total}
          hasMore={list.hasMore}
          loading={list.loadingMore}
          failed={list.failed}
          noun="announcements"
          onMore={() => void list.loadMore()}
          onRetry={() => void list.retry()}
        />
      </div>
    </PageContainer>
  );
}
