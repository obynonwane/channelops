'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Stats = { announcementsSent: number; channelsConnected: number; activeReminders: number };
type Team = { members: unknown[]; total?: number };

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
  const [seatCount, setSeatCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      fetch(`${BASE}/api/stats`, { credentials: 'include' }).then((r) => r.json() as Promise<Stats>),
      fetch(`${BASE}/api/team?limit=1`, { credentials: 'include' }).then((r) => r.json() as Promise<Team>),
    ])
      .then(([s, t]) => {
        setStats(s);
        setSeatCount(t.total ?? (Array.isArray(t.members) ? t.members.length : 0));
      })
      .catch(() => setError('Failed to load usage data.'))
      .finally(() => setLoading(false));
  }, []);

  const channelUsed = stats?.channelsConnected ?? 0;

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
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>What your team is using right now.</p>
        </div>
        <Link
          href="/settings/billing"
          style={{ fontSize: 13, color: 'var(--color-brand)', textDecoration: 'none', fontWeight: 500 }}
        >
          Billing settings →
        </Link>
      </div>

      <div style={card}>
        <p style={label}>Connected</p>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>Channels connected</span>
          <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{fmt(channelUsed)}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>Team members</span>
          <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{fmt(seatCount)}</span>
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
