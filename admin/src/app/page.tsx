'use client';

import { useState, useEffect } from 'react';
import { adminFetch, getAdminRole } from '@/lib/admin-fetch';
import { Card, EmptyState, Note, PageHead, Pill } from '@/components/ui';
import { PlanBars, Stats, type AnalyticsData } from '@/components/platform-stats';

const APP_NAME = process.env['NEXT_PUBLIC_APP_NAME'] ?? 'ChannelOps';

const ROLE_LABELS: Record<string, string> = { superadmin: 'Super Admin', growth: 'Growth' };

const QUICK_LINKS = [
  { href: '/orgs', label: 'Organisations', desc: 'View and manage customer orgs' },
  { href: '/feature-flags', label: 'Feature flags', desc: 'Toggle features per tier' },
  { href: '/approval-queue', label: 'Approvals', desc: 'Review pending high-impact actions' },
  { href: '/analytics', label: 'Analytics', desc: 'Platform usage and growth metrics' },
  { href: '/audit-log', label: 'Audit log', desc: 'Full record of all admin panel actions' },
  { href: '/users', label: 'Users', desc: 'Search across all platform users' },
  { href: '/system-settings', label: 'System settings', desc: 'Platform-wide configuration' },
];

function RecentSignups({ orgs }: { orgs: AnalyticsData['recentOrgs'] }) {
  return (
    <Card title="Recent signups">
      {orgs.length === 0 ? (
        <EmptyState title="No orgs yet" />
      ) : (
        <div className="ui-card-pad">
          {orgs.slice(0, 6).map((org) => (
            <div key={org.id} className="ui-list-row">
              <div>
                <div style={{ fontWeight: 600 }}>{org.name}</div>
                <div className="ui-sub">{new Date(org.createdAt).toLocaleDateString()}</div>
              </div>
              <Pill tone={org.plan === 'trial' ? 'idle' : 'good'}>{org.plan}</Pill>
            </div>
          ))}
          <a href="/orgs" className="ui-auth-link" style={{ textAlign: 'left' }}>
            View all organisations →
          </a>
        </div>
      )}
    </Card>
  );
}

function QuickLinks() {
  return (
    <>
      <h2 className="ui-card-title" style={{ margin: '8px 0 12px' }}>
        Quick access
      </h2>
      <div className="ui-links">
        {QUICK_LINKS.map((link) => (
          <a key={link.href} href={link.href} className="ui-link">
            <strong>{link.label}</strong>
            <span>{link.desc}</span>
          </a>
        ))}
      </div>
    </>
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

  return (
    <div className="ui-page">
      <PageHead title={`${APP_NAME} Admin`}>
        Signed in as {ROLE_LABELS[role] ?? 'System Admin'} · Platform-wide controls and oversight
      </PageHead>
      <Note message={error ? { ok: false, text: `Could not load platform stats: ${error}` } : null} />
      {!data && !error && <EmptyState title="Loading platform stats…" />}
      {data && (
        <>
          <Stats data={data} />
          <div className="ui-cols">
            <PlanBars plans={data.orgs.byPlan} />
            <RecentSignups orgs={data.recentOrgs} />
          </div>
        </>
      )}
      <QuickLinks />
    </div>
  );
}
