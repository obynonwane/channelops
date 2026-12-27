'use client';

import { useState, useEffect } from 'react';
import { adminFetch } from '@/lib/admin-fetch';

type PlanCount = { plan: string; count: number };

type AnalyticsData = {
  orgs: {
    total: number;
    paid: number;
    trial: number;
    suspended: number;
    emergencyStop: number;
    byPlan: PlanCount[];
  };
  users: { total: number };
  recentOrgs: { id: string; name: string; plan: string; createdAt: string }[];
  recentTrialActivity: {
    id: string;
    orgId: string;
    eventType: string;
    daysAdded: number | null;
    actorRole: string;
    reason: string | null;
    createdAt: string;
  }[];
};

type ModerationData = {
  suppressionEvents: {
    id: string;
    orgId: string;
    identifier: string;
    platform: string | null;
    reason: string | null;
    createdAt: string;
  }[];
  volumeFlags: {
    orgId: string;
    last24hDeliveries: number;
    dailyAvg: number;
    anomaly: boolean;
  }[];
};

const PLAN_COLORS: Record<string, string> = {
  trial: '#9ca3af',
  starter: '#3b82f6',
  pro: '#8b5cf6',
  growth: '#10b981',
  scale: '#f59e0b',
};

const PLAN_ORDER = ['trial', 'seat'];
const planRank = (plan: string) => (PLAN_ORDER.includes(plan) ? PLAN_ORDER.indexOf(plan) : PLAN_ORDER.length);

function StatCard({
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
    <div
      style={{
        background: '#fff',
        border: '1px solid #E5E3DF',
        borderRadius: 8,
        padding: '1.25rem 1.5rem',
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: '#888',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 32, fontWeight: 800, color: accent ?? '#0F0E0C', lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: '#aaa', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [modData, setModData] = useState<ModerationData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      adminFetch<AnalyticsData>('/admin/analytics'),
      adminFetch<ModerationData>('/admin/moderation/signals'),
    ])
      .then(([a, m]) => {
        setData(a);
        setModData(m);
      })
      .catch((e) => setError(String(e)));
  }, []);

  if (error) return <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>;
  if (!data)
    return (
      <div>
        <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#888', fontSize: 13 }}>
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
          Loading analytics…
        </div>
      </div>
    );

  const sortedPlans = [...data.orgs.byPlan].sort((a, b) => planRank(a.plan) - planRank(b.plan));

  const maxCount = Math.max(...sortedPlans.map((p) => p.count), 1);

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Analytics</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
          Platform usage overview — read-only, refreshed on load
        </p>
      </div>

      {/* Stat cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem',
        }}
      >
        <StatCard label="Total orgs" value={data.orgs.total} />
        <StatCard
          label="Paid orgs"
          value={data.orgs.paid}
          sub={`${data.orgs.total ? Math.round((data.orgs.paid / data.orgs.total) * 100) : 0}% of total`}
          accent="#059669"
        />
        <StatCard label="Trial orgs" value={data.orgs.trial} />
        <StatCard label="Total users" value={data.users.total} />
        <StatCard
          label="Suspended"
          value={data.orgs.suspended}
          {...(data.orgs.suspended > 0 && { accent: '#DC2626' })}
        />
        <StatCard
          label="Emergency stop"
          value={data.orgs.emergencyStop}
          {...(data.orgs.emergencyStop > 0 && { accent: '#C84000' })}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '2rem' }}>
        {/* Plan distribution */}
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}>
          <h3 style={{ margin: '0 0 1rem', fontSize: 14, fontWeight: 700, color: '#0F0E0C' }}>Orgs by plan</h3>
          {sortedPlans.length === 0 ? (
            <p style={{ fontSize: 13, color: '#aaa', margin: 0 }}>No data yet</p>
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
                      transition: 'width 0.4s',
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Recent trial activity */}
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, padding: '1.25rem 1.5rem' }}>
          <h3 style={{ margin: '0 0 1rem', fontSize: 14, fontWeight: 700, color: '#0F0E0C' }}>Recent trial activity</h3>
          {data.recentTrialActivity.length === 0 ? (
            <p style={{ fontSize: 13, color: '#aaa', margin: 0 }}>No trial events yet</p>
          ) : (
            data.recentTrialActivity.map((ev) => (
              <div key={ev.id} style={{ marginBottom: '0.75rem', fontSize: 12, lineHeight: 1.5 }}>
                <span style={{ fontWeight: 700, textTransform: 'capitalize', color: '#0F0E0C' }}>{ev.eventType}</span>
                {ev.daysAdded != null && <span style={{ color: '#059669', fontWeight: 600 }}> +{ev.daysAdded}d</span>}
                {' · '}
                <span style={{ color: '#888' }}>
                  {new Date(ev.createdAt).toLocaleDateString()} by {ev.actorRole}
                </span>
                {ev.reason && <div style={{ color: '#aaa', fontSize: 11 }}>{ev.reason}</div>}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Recently created orgs */}
      <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #E5E3DF' }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0F0E0C' }}>Recently created organisations</h3>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#F9F8F6', textAlign: 'left' }}>
              <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>Name</th>
              <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>Plan</th>
              <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>Joined</th>
            </tr>
          </thead>
          <tbody>
            {data.recentOrgs.map((org) => (
              <tr key={org.id} style={{ borderTop: '1px solid #E5E3DF' }}>
                <td style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#0F0E0C' }}>{org.name}</td>
                <td style={{ padding: '0.6rem 1.25rem' }}>
                  <span
                    style={{
                      background: PLAN_COLORS[org.plan] ?? '#999',
                      color: '#fff',
                      padding: '2px 8px',
                      borderRadius: 20,
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'capitalize',
                    }}
                  >
                    {org.plan}
                  </span>
                </td>
                <td style={{ padding: '0.6rem 1.25rem', color: '#666' }}>
                  {new Date(org.createdAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
            {data.recentOrgs.length === 0 && (
              <tr>
                <td colSpan={3} style={{ padding: '2rem', textAlign: 'center', color: '#aaa', fontSize: 13 }}>
                  No organisations yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Moderation signals */}
      {modData && (
        <div style={{ marginTop: '2rem' }}>
          <h2 style={{ margin: '0 0 1rem', fontSize: 16, fontWeight: 700, color: '#0F0E0C' }}>
            Moderation signals — last 7 days
          </h2>

          {modData.volumeFlags.length > 0 && (
            <div
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                borderRadius: 8,
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
              }}
            >
              <h3 style={{ margin: '0 0 0.75rem', fontSize: 14, fontWeight: 700, color: '#DC2626' }}>
                Volume anomalies
              </h3>
              {modData.volumeFlags.map((f) => (
                <div key={f.orgId} style={{ fontSize: 13, color: '#7F1D1D', marginBottom: 4 }}>
                  Org{' '}
                  <code style={{ fontFamily: 'monospace', background: '#FEE2E2', padding: '0 4px', borderRadius: 3 }}>
                    {f.orgId.slice(0, 8)}…
                  </code>{' '}
                  sent to <strong>{f.last24hDeliveries}</strong> channels today (avg {f.dailyAvg}/day)
                </div>
              ))}
            </div>
          )}

          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #E5E3DF' }}>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0F0E0C' }}>
                Recent suppressions ({modData.suppressionEvents.length})
              </h3>
            </div>
            {modData.suppressionEvents.length === 0 ? (
              <p style={{ padding: '1.5rem', margin: 0, fontSize: 13, color: '#aaa', textAlign: 'center' }}>
                No suppression events this week
              </p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#F9F8F6', textAlign: 'left' }}>
                    <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>Identifier</th>
                    <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>Platform</th>
                    <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>Reason</th>
                    <th style={{ padding: '0.6rem 1.25rem', fontWeight: 600, color: '#555' }}>When</th>
                  </tr>
                </thead>
                <tbody>
                  {modData.suppressionEvents.slice(0, 50).map((e) => (
                    <tr key={e.id} style={{ borderTop: '1px solid #E5E3DF' }}>
                      <td style={{ padding: '0.6rem 1.25rem', fontFamily: 'monospace', fontSize: 12 }}>
                        {e.identifier}
                      </td>
                      <td style={{ padding: '0.6rem 1.25rem', color: '#666' }}>{e.platform ?? 'all'}</td>
                      <td style={{ padding: '0.6rem 1.25rem' }}>
                        <span
                          style={{
                            background:
                              e.reason === 'stop'
                                ? '#FEF2F2'
                                : e.reason === 'bounce' || e.reason === 'complaint'
                                  ? '#FFF7ED'
                                  : '#F0FDF4',
                            color:
                              e.reason === 'stop'
                                ? '#DC2626'
                                : e.reason === 'bounce' || e.reason === 'complaint'
                                  ? '#C2410C'
                                  : '#166534',
                            padding: '2px 8px',
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          {e.reason ?? 'manual'}
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 1.25rem', color: '#888', fontSize: 12 }}>
                        {new Date(e.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
