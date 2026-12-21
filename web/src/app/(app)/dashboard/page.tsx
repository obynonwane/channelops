'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { isUnhealthy } from '../../../lib/channel-health';
import { stats, auth, partners, channels as channelsApi, type DashboardStats } from '../../../lib/api';
import { useSpace } from '../../../contexts/SpaceContext';
import NeedsYou from '../../../components/NeedsYou';
import { PageContainer } from '../../../components/PageContainer';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function StatCard({
  label,
  value,
  loading,
  accent,
  icon,
  href,
}: {
  label: string;
  value: number;
  loading: boolean;
  accent?: string;
  icon: React.ReactNode;
  href?: string;
}) {
  const content = (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: '20px 22px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 14,
        transition: 'border-color 150ms, box-shadow 150ms',
      }}
      onMouseEnter={(e) => {
        if (href) {
          (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand-border)';
          (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(200,64,0,0.06)';
        }
      }}
      onMouseLeave={(e) => {
        if (href) {
          (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-border)';
          (e.currentTarget as HTMLElement).style.boxShadow = 'none';
        }
      }}
    >
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: 8,
          background: accent ?? 'var(--color-brand-light)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: 'var(--color-text-secondary)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            marginBottom: 6,
          }}
        >
          {label}
        </p>
        {loading ? (
          <div className="skeleton" style={{ width: 48, height: 26 }} />
        ) : (
          <p
            style={{
              fontSize: 28,
              fontWeight: 700,
              lineHeight: 1,
              color: 'var(--color-text)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {value.toLocaleString()}
          </p>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} style={{ textDecoration: 'none', display: 'block' }}>
        {content}
      </Link>
    );
  }
  return content;
}

type Step = {
  label: string;
  done: boolean;
  href?: string | undefined;
  cta?: string | undefined;
  lockedMsg?: string | undefined;
};

function OnboardingChecklist({
  channelCount,
  totalSent,
  onDismiss,
}: {
  channelCount: number;
  totalSent: number;
  onDismiss: () => void;
}) {
  const steps: Step[] = [
    {
      label: 'Create your account',
      done: true,
    },
    {
      label: 'Connect your first channel',
      done: channelCount > 0,
      href: '/channels',
      cta: 'Connect a channel',
    },
    {
      label: 'Send a test message',
      done: channelCount > 0,
      href: channelCount > 0 ? '/announcements/new' : undefined,
      cta: 'Send a test',
      lockedMsg: 'Connect a channel first',
    },
    {
      label: 'Send your first announcement',
      done: totalSent > 0,
      href: totalSent === 0 && channelCount > 0 ? '/announcements/new' : undefined,
      cta: 'Send now',
      lockedMsg: 'Send a test first',
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allDone = completedCount === steps.length;
  const progress = Math.round((completedCount / steps.length) * 100);

  return (
    <div
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 12,
        padding: '22px 24px',
        marginBottom: 28,
        background: 'var(--color-surface)',
        position: 'relative',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          marginBottom: 16,
          gap: 16,
        }}
      >
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', marginBottom: 4 }}>
            {allDone ? "You're all set!" : 'Get started with ChannelOps'}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                flex: 1,
                height: 4,
                borderRadius: 4,
                background: 'var(--color-border)',
                overflow: 'hidden',
                maxWidth: 200,
              }}
            >
              <div
                style={{
                  height: '100%',
                  borderRadius: 4,
                  width: `${progress}%`,
                  background: allDone ? '#059669' : 'var(--color-brand)',
                  transition: 'width 300ms ease',
                }}
              />
            </div>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
              {completedCount} of {steps.length} steps
            </p>
          </div>
        </div>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--color-text-disabled)',
            padding: '2px 4px',
            fontSize: 18,
            lineHeight: 1,
            borderRadius: 4,
            flexShrink: 0,
          }}
        >
          ×
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {steps.map((step, i) => {
          const isLocked =
            !step.done && (i === 2 ? channelCount === 0 : i === 3 ? channelCount === 0 || totalSent === 0 : false);

          return (
            <div
              key={step.label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 14px',
                borderRadius: 8,
                background: step.done ? 'rgba(5,150,105,0.04)' : isLocked ? 'transparent' : 'rgba(200,64,0,0.03)',
                border: step.done ? '1px solid rgba(5,150,105,0.12)' : '1px solid transparent',
                opacity: isLocked ? 0.5 : 1,
              }}
            >
              {step.done ? (
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: '#059669',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    fill="none"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M1.5 5l2.5 2.5 5-5" />
                  </svg>
                </div>
              ) : (
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    border: `1.5px solid ${isLocked ? 'var(--color-border)' : 'var(--color-brand)'}`,
                    background: 'transparent',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 10,
                    fontWeight: 600,
                    color: isLocked ? 'var(--color-text-disabled)' : 'var(--color-brand)',
                  }}
                >
                  {i + 1}
                </div>
              )}

              <span
                style={{
                  fontSize: 13,
                  flex: 1,
                  color: step.done ? 'var(--color-text-secondary)' : 'var(--color-text)',
                  textDecoration: step.done ? 'line-through' : 'none',
                }}
              >
                {step.label}
              </span>

              {step.done ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#059669',
                    background: 'rgba(5,150,105,0.1)',
                    borderRadius: 4,
                    padding: '2px 8px',
                  }}
                >
                  Done
                </span>
              ) : isLocked ? (
                <span style={{ fontSize: 11, color: 'var(--color-text-disabled)' }}>{step.lockedMsg}</span>
              ) : step.href ? (
                <Link
                  href={step.href}
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--color-brand)',
                    textDecoration: 'none',
                    background: 'var(--color-brand-light)',
                    borderRadius: 5,
                    padding: '4px 10px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {step.cta}
                </Link>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QuickActionCard({
  href,
  icon,
  iconBg,
  title,
  description,
}: {
  href: string;
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: '18px 20px',
        textDecoration: 'none',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 14,
        transition: 'border-color 150ms, box-shadow 150ms',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(200,64,0,0.06)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = 'none';
      }}
    >
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: 8,
          background: iconBg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div>
        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', marginBottom: 3 }}>{title}</p>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>{description}</p>
      </div>
    </Link>
  );
}

type ChannelHealthItem = { id: string; name: string; platform: string; status?: string; healthStatus?: string };

function ConnectionHealthStrip({ items }: { items: ChannelHealthItem[] }) {
  if (items.length === 0) return null;
  const unhealthy = items.filter(isUnhealthy);
  const color = unhealthy.length > 0 ? 'var(--color-warning)' : 'var(--color-success)';
  const bg = unhealthy.length > 0 ? 'var(--color-warning-light)' : 'var(--color-success-light)';
  const border = color;

  return (
    <div
      style={{
        marginBottom: 28,
        padding: '12px 16px',
        borderRadius: 9,
        background: bg,
        border: `1px solid ${border}`,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
        <span style={{ fontSize: 13, fontWeight: 600, color }}>
          {unhealthy.length > 0
            ? `${unhealthy.length} of ${items.length} channels need attention: ${unhealthy
                .slice(0, 3)
                .map((c) => c.name)
                .join(', ')}${unhealthy.length > 3 ? ' and more' : ''}`
            : `All ${items.length} channel${items.length > 1 ? 's' : ''} connected`}
        </span>
      </div>
      {unhealthy.length > 0 && (
        <Link
          href="/channels"
          style={{
            fontSize: 12,
            fontWeight: 500,
            color,
            textDecoration: 'none',
            background: 'rgba(220,38,38,0.1)',
            borderRadius: 5,
            padding: '3px 10px',
          }}
        >
          Review channels →
        </Link>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
        {items.slice(0, 8).map((c) => {
          const isOk = !isUnhealthy(c);
          return (
            <span
              key={c.id}
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 4,
                background: isOk ? 'rgba(5,150,105,0.1)' : 'rgba(220,38,38,0.1)',
                color: isOk ? '#059669' : '#DC2626',
                border: `1px solid ${isOk ? 'rgba(5,150,105,0.2)' : 'rgba(220,38,38,0.2)'}`,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: isOk ? '#059669' : '#DC2626',
                  flexShrink: 0,
                }}
              />
              {c.name}
            </span>
          );
        })}
        {items.length > 8 && (
          <span style={{ fontSize: 11, color: 'var(--color-text-disabled)', padding: '2px 4px' }}>
            +{items.length - 8} more
          </span>
        )}
      </div>
    </div>
  );
}

type PendingItem = { platform: string; label: string; detail: string };

function GettingReadyWidget({ items }: { items: PendingItem[] }) {
  const [collapsed, setCollapsed] = useState(false);
  if (items.length === 0) return null;
  return (
    <div
      style={{
        border: '1px solid rgba(251,191,36,0.4)',
        borderRadius: 10,
        marginBottom: 20,
        background: 'rgba(254,252,232,0.6)',
        overflow: 'hidden',
      }}
    >
      <button
        onClick={() => setCollapsed((c) => !c)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15 }}>⏳</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#92400E' }}>
            Getting ready — {items.length} item{items.length !== 1 ? 's' : ''} pending
          </span>
        </div>
        <span style={{ fontSize: 12, color: '#B45309' }}>{collapsed ? '▼' : '▲'}</span>
      </button>
      {!collapsed && (
        <div style={{ padding: '0 16px 14px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            {items.map((item) => (
              <div key={item.platform} style={{ display: 'flex', gap: 10 }}>
                <span style={{ fontSize: 14 }}>⏳</span>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 500, color: '#92400E', margin: '0 0 2px' }}>{item.label}</p>
                  <p style={{ fontSize: 12, color: '#B45309', margin: 0 }}>{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <a
            href="/announcements/new"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 500,
              color: '#92400E',
              textDecoration: 'none',
            }}
          >
            While you wait: compose your first announcement →
          </a>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const { activeSpaceId, activeSpace, joinedSpaces } = useSpace();
  const [data, setData] = useState<DashboardStats | null>(null);
  const [partnerCount, setPartnerCount] = useState<number | null>(null);
  const [userName, setUserName] = useState<string>('');
  const [channelItems, setChannelItems] = useState<ChannelHealthItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [trialPaused, setTrialPaused] = useState<{ reason: string; daysLeft: number | null } | null>(null);
  const [pendingItems, setPendingItems] = useState<PendingItem[]>([]);

  useEffect(() => {
    if (!activeSpaceId) return;
    Promise.all([
      stats.dashboard(activeSpaceId),
      partners
        .list(activeSpaceId)
        .then((p) => p.partners.length)
        .catch(() => 0),
      auth
        .session()
        .then((s) => s.user?.name ?? '')
        .catch(() => ''),
      channelsApi
        .list(activeSpaceId)
        .then((r) => r.channels as ChannelHealthItem[])
        .catch(() => [] as ChannelHealthItem[]),
    ])
      .then(([s, pCount, name, chans]) => {
        setData(s);
        if (s.trialPause) {
          const reasonLabel = s.trialPause.reason.includes('whatsapp')
            ? 'WhatsApp Business verification'
            : '10DLC registration';
          setTrialPaused({ reason: reasonLabel, daysLeft: s.trialPause.daysLeft });
        }
        setPartnerCount(pCount);
        setUserName(name);
        setChannelItems(chans);
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    try {
      if (localStorage.getItem('channelops_onboarding_dismissed') === '1') {
        setDismissed(true);
      }
    } catch {
      // localStorage not available
    }

    // Check if trial is paused + build getting-ready pending items
    const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
    Promise.all([
      fetch(`${BASE}/api/sms-registration`, { credentials: 'include' })
        .then((r) => r.json() as Promise<{ status?: string }>)
        .catch(() => ({})),
      channelsApi
        .list(activeSpaceId)
        .then((r) => r.channels)
        .catch(() => [] as ChannelHealthItem[]),
    ])
      .then(([smsReg, chans]) => {
        const pending: PendingItem[] = [];
        const PLATFORM_LABELS_LOCAL: Record<string, string> = {
          whatsapp: 'WhatsApp',
          teams: 'Teams',
          google_chat: 'Google Chat',
        };
        for (const ch of chans) {
          if ((ch as { status?: string }).status === 'pending_approval') {
            const pl = (ch as { platform?: string }).platform ?? '';
            pending.push({
              platform: pl,
              label: `${PLATFORM_LABELS_LOCAL[pl] ?? pl}: pending platform approval`,
              detail:
                pl === 'whatsapp'
                  ? 'Meta Business verification typically takes 1–3 days.'
                  : "Approval typically takes 24–48 hours. We'll email you when ready.",
            });
          }
        }
        if ('status' in smsReg && (smsReg.status === 'pending' || smsReg.status === 'in_progress')) {
          pending.push({
            platform: 'sms',
            label: 'SMS: US carrier registration in progress (10DLC)',
            detail: 'International SMS is available now. US registration typically takes 24–72 hours.',
          });
        }
        setPendingItems(pending);
      })
      .catch(() => {});
  }, [activeSpaceId]);

  function handleDismiss() {
    setDismissed(true);
    try {
      localStorage.setItem('channelops_onboarding_dismissed', '1');
    } catch {
      // ignore
    }
  }

  const s = data ?? { announcementsSent: 0, channelsConnected: 0, activeReminders: 0 };
  const channelCount = s.channelsConnected;
  const totalSent = s.announcementsSent;
  const showChecklist = !loading && !dismissed && (channelCount === 0 || totalSent === 0);

  const firstName = userName.split(' ')[0] ?? userName;

  return (
    <PageContainer>
      {/* Greeting */}
      <div style={{ marginBottom: 32 }}>
        <h1
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--color-text)',
            marginBottom: 4,
            letterSpacing: '-0.01em',
          }}
        >
          {greeting()}
          {firstName ? `, ${firstName}` : ''}.
        </h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Here is what is happening in {activeSpace ? activeSpace.name : 'your workspace'}.
          {joinedSpaces.length > 1 && (
            <>
              {' '}
              <Link href="/spaces" style={{ color: 'var(--color-brand)', fontWeight: 600 }}>
                Switch Space
              </Link>
            </>
          )}
        </p>
      </div>

      {activeSpaceId && <NeedsYou spaceId={activeSpaceId} />}

      {/* Getting ready widget — pending platform approvals */}
      {!loading && pendingItems.length > 0 && <GettingReadyWidget items={pendingItems} />}

      {/* Trial-paused banner */}
      {trialPaused && (
        <div
          style={{
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#2563EB"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
          <span style={{ fontSize: 13, color: '#1D4ED8', flex: 1 }}>
            <strong>Your trial is paused</strong> while we wait for your {trialPaused.reason} to be approved.{' '}
            {trialPaused.daysLeft === null ? (
              'Your remaining trial days resume counting once approved.'
            ) : (
              <>
                You have <strong>{trialPaused.daysLeft} days</strong> remaining — they resume counting once approved.
              </>
            )}
          </span>
        </div>
      )}

      {/* Onboarding checklist */}
      {showChecklist && (
        <OnboardingChecklist channelCount={channelCount} totalSent={totalSent} onDismiss={handleDismiss} />
      )}

      {/* Connection health strip — shown once channels are loaded */}
      {!loading && channelItems.length > 0 && <ConnectionHealthStrip items={channelItems} />}

      {/* Stat cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 32,
        }}
      >
        <StatCard
          label="Announcements Sent"
          value={s.announcementsSent}
          loading={loading}
          href="/announcements"
          accent="var(--color-brand-light)"
          icon={
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--color-brand)" strokeWidth="1.5">
              <path d="M2 4h12M2 8h8M2 12h5" strokeLinecap="round" />
              <path d="M13 10l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          }
        />
        <StatCard
          label="Channels Connected"
          value={channelItems.length > 0 ? channelItems.filter((c) => !isUnhealthy(c)).length : s.channelsConnected}
          loading={loading}
          href="/channels"
          accent="#EFF6FF"
          icon={
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3B82F6" strokeWidth="1.5">
              <circle cx="3" cy="8" r="1.5" />
              <circle cx="13" cy="4" r="1.5" />
              <circle cx="13" cy="12" r="1.5" />
              <path d="M4.5 8L11.5 4.5M4.5 8L11.5 11.5" strokeLinecap="round" />
            </svg>
          }
        />
        <StatCard
          label="Active Reminders"
          value={s.activeReminders}
          loading={loading}
          href="/reminders"
          accent="#FFFBEB"
          icon={
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#D97706" strokeWidth="1.5">
              <circle cx="8" cy="8" r="6.5" />
              <path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          }
        />
        <StatCard
          label="Partners"
          value={partnerCount ?? 0}
          loading={loading}
          href="/partners"
          accent="#F0FDF4"
          icon={
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#16A34A" strokeWidth="1.5">
              <path d="M11 14v-1.5a3 3 0 0 0-3-3H4a3 3 0 0 0-3 3V14" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="6" cy="5.5" r="2.5" />
              <path d="M15 14v-1.3a2.5 2.5 0 0 0-1.9-2.4" strokeLinecap="round" />
              <path d="M11 2.1a2.5 2.5 0 0 1 0 4.8" strokeLinecap="round" />
            </svg>
          }
        />
      </div>

      {/* Quick actions */}
      <div style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', marginBottom: 12 }}>Quick actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: 10 }}>
          <QuickActionCard
            href="/announcements/new"
            iconBg="var(--color-brand-light)"
            icon={
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--color-brand)" strokeWidth="1.5">
                <path d="M2 4h12M2 8h8M2 12h5" strokeLinecap="round" />
                <path d="M13 10l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
            title="New announcement"
            description="Write once, deliver to every channel at once."
          />
          <QuickActionCard
            href="/reminders/new"
            iconBg="#FFFBEB"
            icon={
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#D97706" strokeWidth="1.5">
                <circle cx="8" cy="8" r="6.5" />
                <path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
            title="Schedule a reminder"
            description="Recurring check-ins until every partner confirms."
          />
          <QuickActionCard
            href="/settings/integrations"
            iconBg="#EFF6FF"
            icon={
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3B82F6" strokeWidth="1.5">
                <circle cx="3" cy="8" r="1.5" />
                <circle cx="13" cy="4" r="1.5" />
                <circle cx="13" cy="12" r="1.5" />
                <path d="M4.5 8L11.5 4.5M4.5 8L11.5 11.5" strokeLinecap="round" />
              </svg>
            }
            title="Connect a channel"
            description="Add Slack, Telegram, WhatsApp, Discord and more."
          />
          <QuickActionCard
            href="/partners"
            iconBg="#F0FDF4"
            icon={
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#16A34A" strokeWidth="1.5">
                <path d="M8 7V1M5 4l3-3 3 3" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2 10h12v5H2z" rx="1" strokeLinejoin="round" />
              </svg>
            }
            title="Add a partner"
            description="Group external stakeholders by company or team."
          />
        </div>
      </div>

      {/* Explore section — always visible */}
      {!loading && (
        <div>
          <h2 style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', marginBottom: 12 }}>Explore more</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3" style={{ gap: 10 }}>
            {[
              {
                href: '/conversations',
                title: 'Partner replies',
                desc: 'See inbound messages from your partner channels.',
                icon: (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="#60A5FA"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h8A1.5 1.5 0 0 1 12 3.5v5A1.5 1.5 0 0 1 10.5 10H8l-3 2.5V10H2.5A1.5 1.5 0 0 1 1 8.5z" />
                  </svg>
                ),
                iconBg: 'rgba(59,130,246,0.1)',
              },
              {
                href: '/settings/team',
                title: 'Invite teammates',
                desc: 'Add operators and viewers to collaborate.',
                icon: (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="#16A34A"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M11 14v-1.5a3 3 0 0 0-3-3H4a3 3 0 0 0-3 3V14" />
                    <circle cx="6" cy="5.5" r="2.5" />
                    <path d="M13 7v4M11 9h4" />
                  </svg>
                ),
                iconBg: 'rgba(22,163,74,0.1)',
              },
              {
                href: '/settings/endpoint-monitors',
                title: 'Endpoint monitors',
                desc: 'Get alerted the moment a critical URL goes down.',
                icon: (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M1 11L4 7l3 3 3-4 3 2" />
                    <circle cx="14" cy="8" r="1" />
                  </svg>
                ),
                iconBg: 'rgba(220,38,38,0.08)',
              },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 10,
                  padding: '16px 18px',
                  textDecoration: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  transition: 'border-color 150ms, box-shadow 150ms',
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand-border)';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(200,64,0,0.06)';
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-border)';
                  (e.currentTarget as HTMLElement).style.boxShadow = 'none';
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 7,
                    background: item.iconBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {item.icon}
                </div>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', marginBottom: 4 }}>
                    {item.title}
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{item.desc}</p>
                </div>
                <span style={{ fontSize: 12, color: 'var(--color-brand)', fontWeight: 500, marginTop: 'auto' }}>
                  View &rarr;
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
