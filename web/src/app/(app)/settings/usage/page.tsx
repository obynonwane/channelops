'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

const PLAN_LIMITS: Record<string, { channels: number; seats: number }> = {
  trial: { channels: 5, seats: 2 },
  starter: { channels: 20, seats: 3 },
  pro: { channels: 75, seats: 10 },
  growth: { channels: 250, seats: 25 },
  scale: { channels: 750, seats: 75 },
  enterprise: { channels: 0, seats: 0 },
};

type Stats = { announcementsSent: number; channelsConnected: number; activeReminders: number };
type Billing = { plan: string };
type Team = { members: unknown[] };

function ProgressBar({ used, limit, color }: { used: number; limit: number; color: string }) {
  const pct = limit > 0 ? Math.min(Math.round((used / limit) * 100), 100) : 0;
  return (
    <div style={{ flex: 1, height: 6, background: 'var(--color-border)', borderRadius: 3, overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.3s' }} />
    </div>
  );
}

function barColor(used: number, limit: number) {
  if (limit === 0) return '#3B82F6';
  const pct = (used / limit) * 100;
  if (pct >= 90) return '#DC2626';
  if (pct >= 75) return '#D97706';
  return '#16A34A';
}

function fmt(n: number) {
  return n.toLocaleString();
}

const card: React.CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 12,
  padding: '20px 24px',
  marginBottom: 16,
};

const label: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--color-text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.07em',
  marginBottom: 16,
};

export default function UsagePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [plan, setPlan] = useState<string>('trial');
  const [seatCount, setSeatCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      fetch(`${BASE}/api/stats`, { credentials: 'include' }).then((r) => r.json() as Promise<Stats>),
      fetch(`${BASE}/api/billing`, { credentials: 'include' }).then((r) => r.json() as Promise<Billing>),
      fetch(`${BASE}/api/team`, { credentials: 'include' }).then((r) => r.json() as Promise<Team>),
    ])
      .then(([s, b, t]) => {
        setStats(s);
        setPlan(b.plan ?? 'trial');
        setSeatCount(Array.isArray(t.members) ? t.members.length : 0);
      })
      .catch(() => setError('Failed to load usage data.'))
      .finally(() => setLoading(false));
  }, []);

  const limits = PLAN_LIMITS[plan] ?? PLAN_LIMITS['trial']!;
  const channelUsed = stats?.channelsConnected ?? 0;
  const channelLimit = limits.channels;
  const seatLimit = limits.seats;
  const isEnterprise = plan === 'enterprise';

  const atChannelLimit = !isEnterprise && channelLimit > 0 && channelUsed >= channelLimit * 0.9;
  const atSeatLimit = !isEnterprise && seatLimit > 0 && seatCount >= seatLimit * 0.9;
  const showWarning = atChannelLimit || atSeatLimit;

  if (loading) {
    return (
      <div style={{ padding: '32px 40px', maxWidth: 600 }}>
        <div style={{ marginBottom: 28 }}>
          <div className="skeleton" style={{ width: 80, height: 20, marginBottom: 8 }} />
          <div className="skeleton" style={{ width: 220, height: 13 }} />
        </div>
        {[1, 2].map((i) => (
          <div key={i} style={card}>
            <div className="skeleton" style={{ width: 100, height: 11, marginBottom: 16 }} />
            <div className="skeleton" style={{ width: '100%', height: 40 }} />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '32px 40px', maxWidth: 600 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>Usage</h1>
        <div
          style={{
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: 10,
            padding: '14px 18px',
            color: '#DC2626',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '32px 40px', maxWidth: 600 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>Usage</h1>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Current plan: <strong style={{ color: 'var(--color-text)', textTransform: 'capitalize' }}>{plan}</strong>
          </p>
        </div>
        <Link
          href="/settings/billing"
          style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 500 }}
        >
          Billing settings →
        </Link>
      </div>

      {showWarning && (
        <div
          style={{
            background: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <p style={{ fontSize: 13, color: '#92400E', margin: 0 }}>
            You're approaching your plan limits. Upgrade to avoid disruption.
          </p>
          <Link
            href="/settings/billing"
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: '#fff',
              background: 'var(--color-brand)',
              borderRadius: 6,
              padding: '6px 14px',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            Upgrade plan →
          </Link>
        </div>
      )}

      {/* Plan limits */}
      <div style={card}>
        <p style={label}>Plan limits</p>

        {/* Channels */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>Channels connected</span>
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {isEnterprise ? `${fmt(channelUsed)} (unlimited)` : `${fmt(channelUsed)} / ${fmt(channelLimit)}`}
            </span>
          </div>
          {!isEnterprise && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ProgressBar used={channelUsed} limit={channelLimit} color={barColor(channelUsed, channelLimit)} />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: barColor(channelUsed, channelLimit),
                  minWidth: 36,
                  textAlign: 'right',
                }}
              >
                {channelLimit > 0 ? `${Math.round((channelUsed / channelLimit) * 100)}%` : '—'}
              </span>
            </div>
          )}
        </div>

        {/* Seats */}
        <div style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>Team seats</span>
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {isEnterprise ? `${fmt(seatCount)} (unlimited)` : `${fmt(seatCount)} / ${fmt(seatLimit)}`}
            </span>
          </div>
          {!isEnterprise && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ProgressBar used={seatCount} limit={seatLimit} color={barColor(seatCount, seatLimit)} />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: barColor(seatCount, seatLimit),
                  minWidth: 36,
                  textAlign: 'right',
                }}
              >
                {seatLimit > 0 ? `${Math.round((seatCount / seatLimit) * 100)}%` : '—'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Activity this period */}
      <div style={card}>
        <p style={label}>Activity</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {[
            { label: 'Announcements sent (all time)', value: fmt(stats?.announcementsSent ?? 0) },
            { label: 'Active reminders', value: fmt(stats?.activeReminders ?? 0) },
          ].map((row, i) => (
            <div
              key={row.label}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 0',
                borderTop: i > 0 ? '1px solid var(--color-border)' : undefined,
              }}
            >
              <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{row.label}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{row.value}</span>
            </div>
          ))}
        </div>
      </div>

      <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', textAlign: 'right' }}>
        For detailed billing history and invoice downloads, visit{' '}
        <Link href="/settings/billing" style={{ color: 'var(--color-brand)', textDecoration: 'none' }}>
          Billing settings
        </Link>
        .
      </p>
    </div>
  );
}
