'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { conversations as api, type Conversation } from '../../../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../lib/platform';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { DiscoveryBanner } from '../../../components/DiscoveryBanner';
import { PageContainer } from '../../../components/PageContainer';

const TYPE_BADGE: Record<Conversation['type'], { label: string; color: string; bg: string }> = {
  question: { label: 'Question', color: '#60A5FA', bg: 'rgba(59,130,246,0.12)' },
  incident: { label: 'Incident', color: '#F87171', bg: 'rgba(239,68,68,0.12)' },
  status: { label: 'Status update', color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  noise: { label: 'Noise', color: '#9CA3AF', bg: 'rgba(156,163,175,0.12)' },
};

const PRIORITY_COLOR: Record<Conversation['priority'], string> = {
  urgent: '#F87171',
  normal: 'var(--color-text-secondary)',
  low: 'var(--color-text-disabled)',
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

type Tab = 'all' | 'open' | 'resolved' | 'held';
type TypeFilter = 'all' | Conversation['type'];

function PlatformBadge({ platform }: { platform: string }) {
  const color = PLATFORM_COLORS[platform] ?? '#6B7280';
  const label = PLATFORM_LABELS[platform] ?? platform;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 9px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 600,
        background: `${color}18`,
        color,
        flexShrink: 0,
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, flexShrink: 0 }} />
      {label}
    </span>
  );
}

function ConversationRow({ conv }: { conv: Conversation }) {
  const badge = TYPE_BADGE[conv.type];
  return (
    <div
      className="flex-wrap md:flex-nowrap px-4 py-3 md:px-5"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        borderBottom: '1px solid var(--color-border)',
        transition: 'background 0.1s',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = 'var(--color-surface-subtle)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = 'transparent';
      }}
    >
      <PlatformBadge platform={conv.platform} />

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{conv.partnerName}</span>
          <span style={{ fontSize: 12, color: 'var(--color-text-disabled)' }}>· {conv.channelName}</span>
          {conv.priority === 'urgent' && (
            <span style={{ fontSize: 11, fontWeight: 600, color: PRIORITY_COLOR.urgent }}>URGENT</span>
          )}
        </div>
        <p
          style={{
            fontSize: 13,
            color: 'var(--color-text-secondary)',
            margin: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: 600,
          }}
        >
          {conv.subject}
        </p>
      </div>

      <div
        className="w-full md:w-auto"
        style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, flexWrap: 'wrap' }}
      >
        {badge && (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: 4,
              color: badge.color,
              background: badge.bg,
            }}
          >
            {badge.label}
          </span>
        )}
        {conv.confidence !== null && conv.confidence !== undefined && conv.confidence >= 50 && conv.confidence < 80 && (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: 4,
              color: '#D97706',
              background: 'rgba(217,119,6,0.1)',
            }}
            title={`AI confidence: ${conv.confidence}%`}
          >
            Low confidence
          </span>
        )}
        {(conv.confidence === null || conv.confidence === undefined || conv.confidence < 50) && conv.type && (
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: 4,
              color: '#9CA3AF',
              background: 'rgba(156,163,175,0.12)',
            }}
            title={conv.confidence !== null ? `AI confidence: ${conv.confidence}%` : 'Classification unavailable'}
          >
            {conv.confidence === null ? 'Needs review' : 'Held'}
          </span>
        )}
        <span style={{ fontSize: 12, color: 'var(--color-text-disabled)', minWidth: 60, textAlign: 'right' }}>
          {timeAgo(conv.lastMessageAt)}
        </span>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            flexShrink: 0,
            background: conv.status === 'open' ? '#F59E0B' : '#34D399',
          }}
          title={conv.status}
        />
        <Link
          href={`/conversations/${conv.id}`}
          className="inline-flex items-center min-h-[44px] md:min-h-0 ml-auto md:ml-0"
          style={{ fontSize: 13, color: '#60A5FA', textDecoration: 'none', flexShrink: 0 }}
        >
          Reply →
        </Link>
      </div>
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          style={{ display: 'flex', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--color-border)' }}
        >
          <div className="skeleton" style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0 }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="skeleton" style={{ width: '30%', height: 13 }} />
            <div className="skeleton" style={{ width: '60%', height: 13 }} />
          </div>
        </div>
      ))}
    </>
  );
}

const TAB_LABELS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'held', label: 'Held for review' },
];

const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'All types' },
  { key: 'question', label: 'Question' },
  { key: 'incident', label: 'Incident' },
  { key: 'status', label: 'Status update' },
  { key: 'noise', label: 'Noise' },
];

export default function ConversationsPage() {
  const { activeSpaceId } = useSpace();
  const [rows, setRows] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    setLoadError('');
    const params =
      tab === 'held'
        ? { held: '1', spaceId: activeSpaceId }
        : {
            ...(tab !== 'all' && { status: tab }),
            ...(typeFilter !== 'all' && { type: typeFilter }),
            spaceId: activeSpaceId,
          };
    api
      .list(params)
      .then((r) => setRows(r.conversations))
      .catch(() => setLoadError('Could not load conversations. Check your connection and try again.'))
      .finally(() => setLoading(false));
  }, [tab, typeFilter, activeSpaceId]);

  const tabCounts = {
    all: rows.length,
    open: rows.filter((r) => r.status === 'open').length,
    resolved: rows.filter((r) => r.status === 'resolved').length,
    held: 0, // fetched separately; not pre-counted
  };

  const visible =
    tab === 'held'
      ? rows
      : rows.filter((r) => {
          if (tab !== 'all' && r.status !== tab) return false;
          if (typeFilter !== 'all' && r.type !== typeFilter) return false;
          return true;
        });

  return (
    <PageContainer>
      <DiscoveryBanner
        id="discovery-routing-rules"
        icon="🔀"
        title="Auto-assign conversations to the right person"
        description="Set up routing rules to automatically label and assign partner messages based on keywords, platform, or partner."
        ctaLabel="Set up routing rules"
        ctaHref="/settings/routing"
      />
      <PageHeader title="Conversations" description="Inbound messages from your partner channels." />

      {/* Info banner */}
      {tab !== 'held' && (
        <div
          style={{
            marginBottom: 20,
            padding: '12px 16px',
            borderRadius: 8,
            background: 'rgba(59,130,246,0.08)',
            border: '1px solid rgba(59,130,246,0.2)',
            fontSize: 13,
            color: 'var(--color-text-secondary)',
          }}
        >
          <strong style={{ color: 'var(--color-text)' }}>Enable partner replies</strong> on your channels to see inbound
          messages here. Go to{' '}
          <Link href="/channels" style={{ color: '#60A5FA', textDecoration: 'none' }}>
            Channels
          </Link>{' '}
          → select a channel → Enable partner replies.
        </div>
      )}

      {tab === 'held' && (
        <div
          style={{
            marginBottom: 20,
            padding: '12px 16px',
            borderRadius: 8,
            background: 'rgba(217,119,6,0.08)',
            border: '1px solid rgba(217,119,6,0.2)',
            fontSize: 13,
            color: 'var(--color-text-secondary)',
          }}
        >
          <strong style={{ color: 'var(--color-text)' }}>Low-confidence classifications.</strong> These messages were
          classified by AI with less than 50% confidence, or couldn&apos;t be classified. Click a message to reclassify
          manually.
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
        {TAB_LABELS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 500,
              border: 'none',
              cursor: 'pointer',
              background: tab === key ? 'var(--color-surface)' : 'transparent',
              color: tab === key ? 'var(--color-text)' : 'var(--color-text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {label}
            {tabCounts[key] > 0 && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '1px 6px',
                  borderRadius: 10,
                  background: tab === key ? 'rgba(255,255,255,0.12)' : 'var(--color-surface-subtle)',
                  color: tab === key ? 'var(--color-text)' : 'var(--color-text-disabled)',
                }}
              >
                {tabCounts[key]}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Type filter pills */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        {TYPE_FILTERS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTypeFilter(key)}
            style={{
              padding: '4px 12px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 500,
              border: '1px solid',
              borderColor: typeFilter === key ? '#60A5FA' : 'var(--color-border)',
              background: typeFilter === key ? 'rgba(59,130,246,0.12)' : 'transparent',
              color: typeFilter === key ? '#60A5FA' : 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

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

      {/* List */}
      {!loadError && (
        <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
          {loading ? (
            <SkeletonRows />
          ) : visible.length === 0 ? (
            <div style={{ padding: '60px 32px', textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}>{tab === 'held' ? '✅' : '💬'}</div>
              <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginBottom: 8 }}>
                {tab === 'held' ? 'Nothing held for review.' : 'No conversations yet.'}
              </p>
              <p style={{ fontSize: 13, color: 'var(--color-text-disabled)', maxWidth: 380, margin: '0 auto 20px' }}>
                {tab === 'held'
                  ? 'Messages the AI classified with low confidence appear here for manual review.'
                  : 'Partner messages will appear here once you enable partner replies on your channels.'}
              </p>
              {tab !== 'held' && (
                <Link href="/channels" className="btn btn-secondary" style={{ fontSize: 13 }}>
                  Go to Channels →
                </Link>
              )}
            </div>
          ) : (
            visible.map((conv) => <ConversationRow key={conv.id} conv={conv} />)
          )}
        </div>
      )}
    </PageContainer>
  );
}
