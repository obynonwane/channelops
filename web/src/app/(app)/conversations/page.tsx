'use client';

import { useState } from 'react';
import Link from 'next/link';
import { conversations as api, type Conversation } from '../../../lib/api';
import type { ConversationType } from '../../../lib/conversation-row';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../lib/platform';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { DiscoveryBanner } from '../../../components/DiscoveryBanner';
import { PageContainer } from '../../../components/PageContainer';
import ShowMore from '../../../components/ShowMore';
import { usePagedList } from '../../../lib/use-paged-list';

const TYPE_BADGE: Record<ConversationType, { label: string; color: string; bg: string }> = {
  question: { label: 'Question', color: '#60A5FA', bg: 'rgba(59,130,246,0.12)' },
  incident: { label: 'Incident', color: '#F87171', bg: 'rgba(239,68,68,0.12)' },
  status: { label: 'Status update', color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  ack: { label: 'Confirmation', color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  noise: { label: 'Noise', color: '#9CA3AF', bg: 'rgba(156,163,175,0.12)' },
};

const PRIORITY_COLOR: Record<Conversation['priority'], string> = {
  urgent: '#F87171',
  normal: 'var(--color-text-secondary)',
  low: 'var(--color-text-disabled)',
};

const STATUS_DOT: Record<Conversation['status'], string> = {
  open: '#F59E0B',
  resolved: '#34D399',
  snoozed: '#9CA3AF',
  ignored: '#9CA3AF',
};

function needsReview(conv: Conversation): boolean {
  return conv.type === null || (conv.confidence ?? 100) < 50;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

type Tab = 'all' | 'open' | 'resolved' | 'held';
type TypeFilter = 'all' | ConversationType;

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
  const badge = conv.type ? TYPE_BADGE[conv.type] : undefined;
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
        {needsReview(conv) && (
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
            background: STATUS_DOT[conv.status],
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
  { key: 'ack', label: 'Confirmation' },
  { key: 'noise', label: 'Noise' },
];

export default function ConversationsPage() {
  const { activeSpaceId } = useSpace();
  const [tab, setTab] = useState<Tab>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  const list = usePagedList<Conversation>(
    async (cursor) => {
      const r = await api.list({
        spaceId: activeSpaceId ?? undefined,
        cursor,
        ...(tab === 'held'
          ? { held: '1' }
          : { ...(tab !== 'all' && { status: tab }), ...(typeFilter !== 'all' && { type: typeFilter }) }),
      });
      return { items: r.conversations, nextCursor: r.nextCursor, total: r.total };
    },
    `${activeSpaceId}|${tab}|${tab === 'held' ? 'all' : typeFilter}`,
    Boolean(activeSpaceId),
  );
  const { loading } = list;
  const visible = list.rows;
  const loadError =
    list.failed && visible.length === 0 ? 'Could not load conversations. Check your connection and try again.' : '';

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
          Turn on <strong style={{ color: 'var(--color-text)' }}>See partner replies</strong> on your channels to see
          inbound messages here. Go to{' '}
          <Link href="/channels" style={{ color: '#60A5FA', textDecoration: 'none' }}>
            Channels
          </Link>{' '}
          and use the switch on a channel, or the bar above the list for every channel of a platform.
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
      <ShowMore
        shown={visible.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        failed={list.failed && visible.length > 0}
        noun="conversations"
        onMore={() => void list.loadMore()}
        onRetry={() => void list.retry()}
      />
    </PageContainer>
  );
}
