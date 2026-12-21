'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { reminders as api, type ReminderConfig } from '../../../lib/api';
import { fmtDate } from '../../../lib/fmt';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';
import { PageContainer } from '../../../components/PageContainer';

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

export default function RemindersPage() {
  const { activeSpaceId } = useSpace();
  const [rows, setRows] = useState<ReminderConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    api
      .list(activeSpaceId)
      .then((r) => setRows(r.reminders))
      .catch(() => setLoadError('Could not load reminders. Check your connection and refresh.'))
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  return (
    <PageContainer>
      <PageHeader
        title="Reminders"
        description="Recurring check-ins until every partner confirms."
        action={
          <Link href="/reminders/new" className="btn btn-primary">
            New reminder
          </Link>
        }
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

      <div className="card" style={{ overflow: 'hidden' }}>
        {!loading && rows.length === 0 && !loadError ? (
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
                      window.location.href = `/reminders/${r.id}`;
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
                        {r.title}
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
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </PageContainer>
  );
}
