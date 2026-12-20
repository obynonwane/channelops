'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { announcements as api, type Announcement } from '../../../lib/api';
import { fmtDate } from '../../../lib/fmt';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';
import { DiscoveryBanner } from '../../../components/DiscoveryBanner';
import { PageContainer } from '../../../components/PageContainer';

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

export default function AnnouncementsPage() {
  const { activeSpaceId } = useSpace();
  const [rows, setRows] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    api
      .list(activeSpaceId)
      .then((r) => setRows(r.announcements))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  const hasSent = rows.some((r) => r.status === 'sent');

  return (
    <PageContainer className="p-4 md:p-8">
      {hasSent && (
        <DiscoveryBanner
          id="discovery-reminders"
          icon="⏰"
          title="Need partners to confirm they've read this?"
          description="Create a Reminder and ChannelOps re-sends until everyone confirms — no manual follow-up."
          ctaLabel="Create a reminder"
          ctaHref="/reminders/new"
        />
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

      <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && rows.length === 0 ? (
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
            <tbody>
              {loading ? (
                <SkeletonRows />
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.id}
                    className="table-row"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      window.location.href = `/announcements/${r.id}`;
                    }}
                  >
                    <td
                      className="max-w-[170px] sm:max-w-[360px]"
                      style={{ padding: '0 16px', fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}
                    >
                      <span
                        style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {r.title}
                      </span>
                      <DeliveryLine row={r} />
                    </td>
                    <td style={{ padding: '0 16px' }}>
                      <span className={`badge ${STATUS_BADGE[r.status] ?? 'badge-draft'}`}>
                        <span className="badge-dot" />
                        {STATUS_LABEL[r.status] ?? r.status}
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
                      {r.status === 'sent' && typeof r.deliveredCount === 'number' ? (
                        <span>
                          {channelsText(r)}
                          {(r.confirmedCount ?? 0) > 0 && (
                            <span style={{ color: 'var(--color-brand)', marginLeft: 6 }}>
                              · {r.confirmedCount} confirmed
                            </span>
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
                      {fmtDate(r.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </PageContainer>
  );
}
