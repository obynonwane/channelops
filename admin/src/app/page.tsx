'use client';

import { useState, useEffect } from 'react';
import { adminFetch, getAdminRole } from '@/lib/admin-fetch';

type AnalyticsData = {
  orgs: {
    total: number;
    paid: number;
    trial: number;
    suspended: number;
    emergencyStop: number;
    byPlan: { plan: string; count: number }[];
  };
  users: { total: number };
  recentOrgs: { id: string; name: string; plan: string; createdAt: string }[];
  recentTrialActivity: unknown[];
};

const APP_NAME = process.env['NEXT_PUBLIC_APP_NAME'] ?? 'ChannelOps';

const PLAN_COLORS: Record<string, string> = {
  trial: '#9ca3af',
  starter: '#3b82f6',
  pro: '#8b5cf6',
  growth: '#10b981',
  scale: '#f59e0b',
  enterprise: '#C84000',
};

const PLAN_ORDER = ['trial', 'seat', 'starter', 'pro', 'growth', 'scale', 'enterprise'];

const QUICK_LINKS = [
  { href: '/orgs', label: 'Organisations', desc: 'View and manage customer orgs', icon: '🏢' },
  { href: '/plan-configs', label: 'Plans', desc: 'Edit tier limits and pricing', icon: '💰' },
  { href: '/feature-flags', label: 'Feature flags', desc: 'Toggle features per tier', icon: '🚩' },
  { href: '/approval-queue', label: 'Approvals', desc: 'Review pending high-impact actions', icon: '✅' },
  { href: '/analytics', label: 'Analytics', desc: 'Platform usage and growth metrics', icon: '📊' },
  { href: '/audit-log', label: 'Audit log', desc: 'Full record of all admin panel actions', icon: '📋' },
  { href: '/users', label: 'Users', desc: 'Search across all platform users', icon: '👤' },
  { href: '/system-settings', label: 'System settings', desc: 'Platform-wide configuration', icon: '⚙️' },
];

function StatTile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: number | string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}>
      <div
        style={{
          fontSize: 11,
          color: '#888',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 36, fontWeight: 800, color: accent ?? '#0F0E0C', lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: '#aaa', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export default function DashboardHome() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState('');
  const [role, setRole] = useState<string>('admin');

  useEffect(() => {
    setRole(getAdminRole());
    adminFetch<AnalyticsData>('/admin/analytics')
      .then(setData)
      .catch((e) => setError(String(e)));
  }, []);

  const roleLabel = role === 'superadmin' ? 'Super Admin' : role === 'growth' ? 'Growth' : 'System Admin';
  const sortedPlans = data
    ? [...data.orgs.byPlan].sort((a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan))
    : [];
  const maxCount = Math.max(...sortedPlans.map((p) => p.count), 1);

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>

      {/* Page header */}
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>{APP_NAME} Admin</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
          Signed in as <strong>{roleLabel}</strong> · Platform-wide controls and oversight
        </p>
      </div>

      {error && (
        <div
          style={{
            background: '#FEE2E2',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '0.75rem 1rem',
            marginBottom: '1.5rem',
            fontSize: 13,
            color: '#991B1B',
          }}
        >
          Could not load platform stats: {error}
        </div>
      )}

      {/* Stats section */}
      {!data && !error ? (
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '2rem', color: '#888', fontSize: 13 }}
        >
          <div
            style={{
              width: 20,
              height: 20,
              border: '3px solid #E5E3DF',
              borderTopColor: '#C84000',
              borderRadius: '50%',
              animation: '_spin 0.8s linear infinite',
              flexShrink: 0,
            }}
          />
          Loading platform stats…
        </div>
      ) : (
        data && (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))',
                gap: '1rem',
                marginBottom: '2rem',
              }}
            >
              <StatTile label="Total orgs" value={data.orgs.total} />
              <StatTile
                label="Paid orgs"
                value={data.orgs.paid}
                {...(data.orgs.total > 0 && {
                  sub: `${Math.round((data.orgs.paid / data.orgs.total) * 100)}% conversion`,
                })}
                accent="#059669"
              />
              <StatTile label="On trial" value={data.orgs.trial} />
              <StatTile label="Total users" value={data.users.total} />
              <StatTile
                label="Suspended"
                value={data.orgs.suspended}
                {...(data.orgs.suspended > 0 && { accent: '#DC2626' })}
              />
              <StatTile
                label="Emergency stop"
                value={data.orgs.emergencyStop}
                {...(data.orgs.emergencyStop > 0 && { accent: '#C84000' })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '2rem' }}>
              {/* Plan distribution */}
              <div
                style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}
              >
                <h2 style={{ margin: '0 0 1rem', fontSize: 13, fontWeight: 700, color: '#0F0E0C' }}>Orgs by plan</h2>
                {sortedPlans.length === 0 ? (
                  <p style={{ fontSize: 12, color: '#aaa', margin: 0 }}>No org data yet</p>
                ) : (
                  sortedPlans.map((p) => (
                    <div key={p.plan} style={{ marginBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                        <span style={{ textTransform: 'capitalize', fontWeight: 600, color: '#0F0E0C' }}>{p.plan}</span>
                        <span style={{ color: '#666' }}>{p.count}</span>
                      </div>
                      <div style={{ background: '#F1F0ED', borderRadius: 4, height: 8 }}>
                        <div
                          style={{
                            width: `${(p.count / maxCount) * 100}%`,
                            background: PLAN_COLORS[p.plan] ?? '#999',
                            height: 8,
                            borderRadius: 4,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Recent signups */}
              <div
                style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '1rem',
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#0F0E0C' }}>Recent signups</h2>
                  <a href="/orgs" style={{ fontSize: 12, color: '#C84000', fontWeight: 600, textDecoration: 'none' }}>
                    View all →
                  </a>
                </div>
                {data.recentOrgs.length === 0 ? (
                  <p style={{ fontSize: 12, color: '#aaa', margin: 0 }}>No orgs yet</p>
                ) : (
                  data.recentOrgs.slice(0, 6).map((org) => (
                    <div
                      key={org.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.6rem',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C' }}>{org.name}</div>
                        <div style={{ fontSize: 11, color: '#aaa' }}>
                          {new Date(org.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                      <span
                        style={{
                          background: PLAN_COLORS[org.plan] ?? '#999',
                          color: '#fff',
                          padding: '2px 7px',
                          borderRadius: 20,
                          fontSize: 10,
                          fontWeight: 700,
                          textTransform: 'capitalize',
                        }}
                      >
                        {org.plan}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )
      )}

      {/* Quick access */}
      <h2
        style={{
          margin: '0 0 1rem',
          fontSize: 12,
          fontWeight: 700,
          color: '#6B7280',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
        }}
      >
        Quick access
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '1rem' }}>
        {QUICK_LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            style={{
              background: '#fff',
              border: '1px solid #E5E3DF',
              borderRadius: 8,
              padding: '1rem 1.25rem',
              textDecoration: 'none',
              display: 'block',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#C84000')}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#E5E3DF')}
          >
            <div style={{ fontSize: 22, marginBottom: 6 }}>{link.icon}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0F0E0C', marginBottom: 2 }}>{link.label}</div>
            <div style={{ fontSize: 12, color: '#6B7280' }}>{link.desc}</div>
          </a>
        ))}
      </div>
    </div>
  );
}
