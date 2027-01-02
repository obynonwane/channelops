'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { spaces as spacesApi, audit, type SpaceMember, type AuditEntry } from '../../../lib/api';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageContainer } from '../../../components/PageContainer';
import ShowMore from '../../../components/ShowMore';
import { usePagedList } from '../../../lib/use-paged-list';

// ── Colour palette ────────────────────────────────────────────────────────────

const AVATAR_PALETTE: [string, string][] = [
  ['var(--color-brand)', '#fff'],
  ['#1d4ed8', '#fff'],
  ['#047857', '#fff'],
  ['#7c3aed', '#fff'],
  ['#be185d', '#fff'],
  ['#b45309', '#fff'],
  ['#0f766e', '#fff'],
  ['#9f1239', '#fff'],
];

function avatarColor(name: string): [string, string] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length]!;
}

const ROLE_STYLES: Record<string, { bg: string; color: string; label: string }> = {
  space_admin: { bg: '#fef3c7', color: '#92400e', label: 'Admin' },
  operator: { bg: '#dbeafe', color: '#1e40af', label: 'Operator' },
  drafter: { bg: '#f3e8ff', color: '#6b21a8', label: 'Drafter' },
  viewer: { bg: '#f1f5f9', color: '#475569', label: 'Viewer' },
};

// ── Action metadata ───────────────────────────────────────────────────────────

type ActionMeta = {
  label: string;
  verb: string; // past tense
  category: string;
  dot: string; // dot colour
  dotBg: string;
  link?: (id: string | null) => string | null;
};

const ACTIONS: Record<string, ActionMeta> = {
  'announcement.created': {
    label: 'Announcement',
    verb: 'created',
    category: 'Announcement',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: (id) => (id ? `/announcements/${id}` : '/announcements'),
  },
  'announcement.updated': {
    label: 'Announcement',
    verb: 'updated',
    category: 'Announcement',
    dot: '#2563eb',
    dotBg: '#dbeafe',
    link: (id) => (id ? `/announcements/${id}` : '/announcements'),
  },
  'announcement.submitted': {
    label: 'Announcement',
    verb: 'sent',
    category: 'Announcement',
    dot: 'var(--color-brand)',
    dotBg: '#ffedd5',
    link: (id) => (id ? `/announcements/${id}` : '/announcements'),
  },
  'announcement.approved': {
    label: 'Announcement',
    verb: 'approved',
    category: 'Announcement',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: (id) => (id ? `/announcements/${id}` : '/announcements'),
  },
  'announcement.rejected': {
    label: 'Announcement',
    verb: 'rejected',
    category: 'Announcement',
    dot: '#dc2626',
    dotBg: '#fee2e2',
    link: (id) => (id ? `/announcements/${id}` : '/announcements'),
  },
  'announcement.cancelled': {
    label: 'Announcement',
    verb: 'cancelled',
    category: 'Announcement',
    dot: '#dc2626',
    dotBg: '#fee2e2',
    link: (id) => (id ? `/announcements/${id}` : '/announcements'),
  },
  'partner.created': {
    label: 'Partner',
    verb: 'added',
    category: 'Partner',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: () => '/partners',
  },
  'partner.updated': {
    label: 'Partner',
    verb: 'updated',
    category: 'Partner',
    dot: '#2563eb',
    dotBg: '#dbeafe',
    link: () => '/partners',
  },
  'partner.deleted': {
    label: 'Partner',
    verb: 'removed',
    category: 'Partner',
    dot: '#dc2626',
    dotBg: '#fee2e2',
    link: () => '/partners',
  },
  'reminder.created': {
    label: 'Reminder',
    verb: 'created',
    category: 'Reminder',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: () => '/reminders',
  },
  'reminder.paused': {
    label: 'Reminder',
    verb: 'paused',
    category: 'Reminder',
    dot: '#6b7280',
    dotBg: '#f1f5f9',
    link: () => '/reminders',
  },
  'reminder.resumed': {
    label: 'Reminder',
    verb: 'resumed',
    category: 'Reminder',
    dot: '#2563eb',
    dotBg: '#dbeafe',
    link: () => '/reminders',
  },
  'reminder.ended': {
    label: 'Reminder',
    verb: 'ended',
    category: 'Reminder',
    dot: '#6b7280',
    dotBg: '#f1f5f9',
    link: () => '/reminders',
  },
  'campaign.created': {
    label: 'Campaign',
    verb: 'created',
    category: 'Campaign',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: () => '/campaigns',
  },
  'campaign.updated': {
    label: 'Campaign',
    verb: 'updated',
    category: 'Campaign',
    dot: '#2563eb',
    dotBg: '#dbeafe',
    link: () => '/campaigns',
  },
  'campaign.deleted': {
    label: 'Campaign',
    verb: 'deleted',
    category: 'Campaign',
    dot: '#dc2626',
    dotBg: '#fee2e2',
    link: () => '/campaigns',
  },
  'custom_field.created': {
    label: 'Custom field',
    verb: 'added',
    category: 'Settings',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: () => '/settings/custom-fields',
  },
  'custom_field.deleted': {
    label: 'Custom field',
    verb: 'deleted',
    category: 'Settings',
    dot: '#dc2626',
    dotBg: '#fee2e2',
    link: () => '/settings/custom-fields',
  },
  'segment.created': {
    label: 'Segment',
    verb: 'created',
    category: 'Segment',
    dot: '#059669',
    dotBg: '#dcfce7',
    link: () => '/segments',
  },
  'segment.deleted': {
    label: 'Segment',
    verb: 'deleted',
    category: 'Segment',
    dot: '#dc2626',
    dotBg: '#fee2e2',
    link: () => '/segments',
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function initials(name: string) {
  return name
    ? name
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '?';
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function dateGroup(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getTime() - 86400000);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day.getTime() === today.getTime()) return 'Today';
  if (day.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

// ── Skeleton ─────────────────────────────────────────────────────────────────

function Skel({ w, h, r = 8 }: { w: string | number; h: number; r?: number }) {
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: r,
        background: 'linear-gradient(90deg, #ece9e4 25%, #f5f3f0 50%, #ece9e4 75%)',
        backgroundSize: '400% 100%',
        animation: 'shimmer 1.4s ease infinite',
        flexShrink: 0,
      }}
    />
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ActivityPage() {
  const { activeSpaceId, activeSpace } = useSpace();
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterMember, setFilterMember] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>('All');

  const feed = usePagedList<AuditEntry>(
    async (cursor) => {
      const r = await audit.list({ spaceId: activeSpaceId ?? undefined, cursor });
      return { items: r.entries, nextCursor: r.nextCursor };
    },
    `${activeSpaceId}`,
    Boolean(activeSpaceId),
  );
  const entries = feed.rows;
  const loading = membersLoading || feed.loading;
  const failed = error !== '' || (feed.failed && entries.length === 0);

  useEffect(() => {
    if (!activeSpaceId) return;
    setMembersLoading(true);
    setError('');
    setFilterMember(null);
    setFilterCategory('All');
    spacesApi
      .members(activeSpaceId)
      .then((mRes) => setMembers(mRes.members))
      .catch(() => setError('Failed to load activity.'))
      .finally(() => setMembersLoading(false));
  }, [activeSpaceId]);

  // Per-member action counts
  const memberActionCount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of entries) map[e.actorId] = (map[e.actorId] ?? 0) + 1;
    return map;
  }, [entries]);

  // Filtered + grouped entries
  const categories = useMemo(() => {
    const cats = new Set<string>();
    for (const e of entries) {
      const meta = ACTIONS[e.action];
      if (meta) cats.add(meta.category);
    }
    return ['All', ...Array.from(cats).sort()];
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (filterMember && e.actorId !== filterMember) return false;
      if (filterCategory !== 'All') {
        const meta = ACTIONS[e.action];
        if (!meta || meta.category !== filterCategory) return false;
      }
      return true;
    });
  }, [entries, filterMember, filterCategory]);

  // Group by date
  const groupedEntries = useMemo(() => {
    const groups: { date: string; items: AuditEntry[] }[] = [];
    let lastDate = '';
    for (const e of filteredEntries) {
      const d = dateGroup(e.createdAt);
      if (d !== lastDate) {
        groups.push({ date: d, items: [] });
        lastDate = d;
      }
      groups[groups.length - 1]!.items.push(e);
    }
    return groups;
  }, [filteredEntries]);

  if (!activeSpaceId) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: 300,
          gap: 12,
        }}
      >
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.5">
          <path d="M3 12h2M19 12h2M12 3v2M12 19v2" strokeLinecap="round" />
          <circle cx="12" cy="12" r="7" />
        </svg>
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: 0 }}>Select a space to see activity</p>
      </div>
    );
  }

  return (
    <PageContainer>
      {/* ── Header ── */}
      <div style={{ marginBottom: 32 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1
              style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: '-0.01em', color: 'var(--color-text)' }}
            >
              Activity
            </h1>
            <p style={{ margin: '5px 0 0', fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
              {activeSpace?.name ?? 'This space'} — who&apos;s here and what they&apos;ve been doing
            </p>
          </div>
          {!loading && (
            <div style={{ display: 'flex', gap: 12 }}>
              <StatPill label="Members" value={members.length} />
              <StatPill label="Actions loaded" value={entries.length} />
            </div>
          )}
        </div>
      </div>

      {failed && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 10,
            padding: '12px 16px',
            color: '#dc2626',
            fontSize: 13,
            marginBottom: 24,
          }}
        >
          {error || 'Failed to load activity.'}
        </div>
      )}

      {/* ── Members ── */}
      <section style={{ marginBottom: 40 }}>
        <SectionLabel>Team in this space</SectionLabel>

        {loading ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {[1, 2, 3].map((i) => (
              <MemberSkeleton key={i} />
            ))}
          </div>
        ) : members.length === 0 ? (
          <p style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>No members yet.</p>
        ) : (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {members.map((m) => {
              const [bg, fg] = avatarColor(m.name || m.email);
              const rs = ROLE_STYLES[m.role] ?? { bg: '#f1f5f9', color: '#475569', label: m.role };
              const count = memberActionCount[m.userId] ?? 0;
              const active = filterMember === m.userId;
              return (
                <button
                  key={m.userId}
                  onClick={() => setFilterMember(active ? null : m.userId)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 16px',
                    borderRadius: 12,
                    cursor: 'pointer',
                    background: active ? '#fff8f5' : 'var(--color-surface)',
                    border: `1.5px solid ${active ? 'var(--color-brand)' : 'var(--color-border)'}`,
                    boxShadow: active ? '0 0 0 3px rgba(var(--color-brand-rgb), 0.08)' : '0 1px 3px rgba(0,0,0,0.04)',
                    transition: 'all 0.15s',
                    textAlign: 'left',
                  }}
                >
                  {/* Avatar */}
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      background: bg,
                      color: fg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 14,
                      fontWeight: 700,
                      flexShrink: 0,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                    }}
                  >
                    {initials(m.name || m.email)}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 13,
                        color: 'var(--color-text)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        maxWidth: 140,
                      }}
                    >
                      {m.name || m.email}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 20,
                          background: rs.bg,
                          color: rs.color,
                        }}
                      >
                        {rs.label}
                      </span>
                      {count > 0 && (
                        <span style={{ fontSize: 10, color: 'var(--color-text-secondary)' }}>
                          {count} action{count !== 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Activity feed ── */}
      <section>
        {/* Filters */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <SectionLabel style={{ margin: 0 }}>
            Recent activity
            {filterMember && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: 'var(--color-brand)',
                  marginLeft: 8,
                  textTransform: 'none',
                  letterSpacing: 0,
                }}
              >
                — filtered by member
              </span>
            )}
          </SectionLabel>

          {/* Category filter pills */}
          {!loading && categories.length > 2 && (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFilterCategory(cat)}
                  style={{
                    padding: '4px 12px',
                    borderRadius: 20,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: `1px solid ${filterCategory === cat ? 'var(--color-brand)' : 'var(--color-border)'}`,
                    background: filterCategory === cat ? 'var(--color-brand)' : 'var(--color-surface)',
                    color: filterCategory === cat ? '#fff' : 'var(--color-text-secondary)',
                    transition: 'all 0.12s',
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <FeedSkeleton key={i} last={i === 6} />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <EmptyFeed
            filtered={filterMember !== null || filterCategory !== 'All'}
            more={feed.hasMore}
            onClear={() => {
              setFilterMember(null);
              setFilterCategory('All');
            }}
          />
        ) : (
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 14,
              overflow: 'hidden',
            }}
          >
            {groupedEntries.map((group, gi) => (
              <div key={group.date}>
                {/* Date header */}
                <div
                  style={{
                    padding: '8px 20px',
                    background: 'var(--color-bg)',
                    borderTop: gi > 0 ? '1px solid var(--color-border)' : undefined,
                    borderBottom: '1px solid var(--color-border)',
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    {group.date}
                  </span>
                </div>

                {group.items.map((entry, i) => {
                  const meta = ACTIONS[entry.action];
                  const [aBg, aFg] = avatarColor(entry.actorName || entry.actorEmail || '?');
                  const rawMeta = entry.metadata as Record<string, unknown> | null;
                  const targetName = String(rawMeta?.name ?? rawMeta?.title ?? rawMeta?.label ?? '');
                  const href = meta?.link?.(entry.targetId) ?? null;
                  const isLast = i === group.items.length - 1;

                  return (
                    <div
                      key={entry.id}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 0,
                        padding: '14px 20px',
                        borderBottom: !isLast ? '1px solid var(--color-border)' : 'none',
                        transition: 'background 0.1s',
                      }}
                    >
                      {/* Timeline column */}
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          marginRight: 14,
                          flexShrink: 0,
                        }}
                      >
                        {/* Actor avatar */}
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            background: aBg,
                            color: aFg,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {initials(entry.actorName || entry.actorEmail || '?')}
                        </div>
                        {/* Connector */}
                        {!isLast && (
                          <div
                            style={{
                              width: 1,
                              flex: 1,
                              minHeight: 12,
                              background: 'var(--color-border)',
                              margin: '4px 0',
                            }}
                          />
                        )}
                      </div>

                      {/* Content */}
                      <div style={{ flex: 1, minWidth: 0, paddingTop: 6 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 12,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 13.5,
                              color: 'var(--color-text)',
                              lineHeight: 1.55,
                              flex: 1,
                              minWidth: 0,
                            }}
                          >
                            <span style={{ fontWeight: 700 }}>{entry.actorName || entry.actorEmail || 'Someone'}</span>{' '}
                            <span style={{ color: 'var(--color-text-secondary)' }}>
                              {meta?.verb ?? entry.action.split('.')[1] ?? 'updated'} a
                            </span>{' '}
                            {/* Category pill */}
                            {meta && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: '1px 8px',
                                  borderRadius: 20,
                                  background: meta.dotBg,
                                  color: meta.dot,
                                  verticalAlign: 'middle',
                                }}
                              >
                                <span
                                  style={{
                                    width: 5,
                                    height: 5,
                                    borderRadius: '50%',
                                    background: meta.dot,
                                    flexShrink: 0,
                                    display: 'inline-block',
                                  }}
                                />
                                {meta.label}
                              </span>
                            )}
                            {/* Target name — linked */}
                            {targetName && href ? (
                              <Link
                                href={href}
                                style={{
                                  display: 'inline',
                                  marginLeft: 6,
                                  fontWeight: 600,
                                  color: 'var(--color-text)',
                                  textDecoration: 'none',
                                  borderBottom: '1px solid var(--color-border)',
                                  transition: 'border-color 0.1s, color 0.1s',
                                }}
                                onMouseEnter={(e) => {
                                  (e.currentTarget as HTMLElement).style.color = 'var(--color-brand)';
                                  (e.currentTarget as HTMLElement).style.borderBottomColor = 'var(--color-brand)';
                                }}
                                onMouseLeave={(e) => {
                                  (e.currentTarget as HTMLElement).style.color = 'var(--color-text)';
                                  (e.currentTarget as HTMLElement).style.borderBottomColor = 'var(--color-border)';
                                }}
                              >
                                &ldquo;{targetName}&rdquo; ↗
                              </Link>
                            ) : targetName ? (
                              <span style={{ marginLeft: 6, fontWeight: 600, color: 'var(--color-text)' }}>
                                &ldquo;{targetName}&rdquo;
                              </span>
                            ) : null}
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              color: 'var(--color-text-secondary)',
                              flexShrink: 0,
                              marginTop: 2,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {timeAgo(entry.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <ShowMore
          shown={entries.length}
          total={null}
          hasMore={feed.hasMore}
          loading={feed.loadingMore}
          failed={feed.failed && entries.length > 0}
          noun="activity"
          onMore={() => void feed.loadMore()}
          onRetry={() => void feed.retry()}
        />
      </section>

      <style>{`
        @keyframes shimmer {
          0%   { background-position: 200% 0 }
          100% { background-position: -200% 0 }
        }
      `}</style>
    </PageContainer>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatPill({ label, value }: { label: string; value: number }) {
  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: '8px 16px',
        textAlign: 'center',
        minWidth: 80,
      }}
    >
      <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--color-text)', lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 3 }}>{label}</div>
    </div>
  );
}

function SectionLabel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 800,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: 'var(--color-text-secondary)',
        marginBottom: 12,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function MemberSkeleton() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 12,
      }}
    >
      <Skel w={40} h={40} r={20} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Skel w={100} h={12} />
        <Skel w={60} h={10} />
      </div>
    </div>
  );
}

function FeedSkeleton({ last }: { last?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 14,
        padding: '14px 20px',
        background: 'var(--color-surface)',
        borderBottom: last ? 'none' : '1px solid var(--color-border)',
      }}
    >
      <Skel w={34} h={34} r={17} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6 }}>
        <Skel w="60%" h={12} />
        <Skel w="35%" h={10} />
      </div>
    </div>
  );
}

function EmptyFeed({ filtered, more, onClear }: { filtered: boolean; more: boolean; onClear: () => void }) {
  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 14,
        padding: '56px 24px',
        textAlign: 'center',
      }}
    >
      {/* Waveform illustration */}
      <svg width="48" height="32" viewBox="0 0 48 32" fill="none" style={{ marginBottom: 16, opacity: 0.3 }}>
        <path
          d="M2 16h4M8 8v16M14 4v24M20 10v12M26 6v20M32 10v12M38 8v16M44 16h2"
          stroke="#0F0E0C"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-text)', marginBottom: 6 }}>
        {filtered ? (more ? 'No match in the activity loaded so far' : 'No matching activity') : 'No activity yet'}
      </div>
      <div
        style={{ fontSize: 13, color: 'var(--color-text-secondary)', maxWidth: 280, margin: '0 auto', lineHeight: 1.6 }}
      >
        {filtered
          ? more
            ? 'Show more to look further back, or remove the filters.'
            : 'Try removing filters to see all activity in this space.'
          : 'Every action your team takes — announcements, partners, reminders — will show up here.'}
      </div>
      {filtered && (
        <button
          onClick={onClear}
          style={{
            marginTop: 16,
            padding: '8px 20px',
            background: 'var(--color-brand-ink)',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
