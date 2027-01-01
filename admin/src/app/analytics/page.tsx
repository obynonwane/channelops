'use client';

import { useState, useEffect } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Banner, Card, EmptyState, Note, PageHead, Pill, Table, type Tone } from '@/components/ui';
import { PlanBars, Stats, type AnalyticsData } from '@/components/platform-stats';

type TrialEvent = {
  id: string;
  orgId: string;
  eventType: string;
  daysAdded: number | null;
  actorRole: string;
  reason: string | null;
  createdAt: string;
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
  volumeFlags: { orgId: string; last24hDeliveries: number; dailyAvg: number; anomaly: boolean }[];
};

const reasonTone = (reason: string | null): Tone =>
  reason === 'stop' ? 'bad' : reason === 'bounce' || reason === 'complaint' ? 'warn' : 'good';

function TrialActivity({ events }: { events: TrialEvent[] }) {
  return (
    <Card title="Recent trial activity">
      {events.length === 0 ? (
        <EmptyState title="No trial events yet" />
      ) : (
        <div className="ui-card-pad">
          {events.map((ev) => (
            <div key={ev.id} className="ui-list-row">
              <div>
                <strong style={{ textTransform: 'capitalize' }}>{ev.eventType}</strong>
                {ev.daysAdded != null && <span className="ui-ok"> +{ev.daysAdded}d</span>}
                <div className="ui-sub">
                  {new Date(ev.createdAt).toLocaleDateString()} by {ev.actorRole}
                  {ev.reason ? ` · ${ev.reason}` : ''}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function RecentOrgs({ orgs }: { orgs: AnalyticsData['recentOrgs'] }) {
  return (
    <Card title="Recently created organisations">
      {orgs.length === 0 ? (
        <EmptyState title="No organisations yet" />
      ) : (
        <Table headers={['Name', 'Plan', 'Joined']}>
          {orgs.map((org) => (
            <tr key={org.id} className="ui-tr">
              <td style={{ fontWeight: 600 }}>{org.name}</td>
              <td>
                <Pill tone={org.plan === 'trial' ? 'idle' : 'good'}>{org.plan}</Pill>
              </td>
              <td className="ui-num">{new Date(org.createdAt).toLocaleDateString()}</td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function Moderation({ data }: { data: ModerationData }) {
  return (
    <>
      <h2 className="ui-card-title" style={{ margin: '8px 0 12px' }}>
        Moderation signals, last 7 days
      </h2>
      {data.volumeFlags.length > 0 && (
        <Banner tone="bad">
          <strong>Volume anomalies</strong>
          {data.volumeFlags.map((f) => (
            <div key={f.orgId}>
              Org <span className="ui-mono">{f.orgId.slice(0, 8)}…</span> sent to <strong>{f.last24hDeliveries}</strong>{' '}
              channels today (average {f.dailyAvg} a day)
            </div>
          ))}
        </Banner>
      )}
      <Card title={`Recent suppressions (${data.suppressionEvents.length})`}>
        {data.suppressionEvents.length === 0 ? (
          <EmptyState title="No suppression events this week" />
        ) : (
          <Table headers={['Identifier', 'Platform', 'Reason', 'When']}>
            {data.suppressionEvents.slice(0, 50).map((e) => (
              <tr key={e.id} className="ui-tr">
                <td className="ui-mono">{e.identifier}</td>
                <td>{e.platform ?? 'all'}</td>
                <td>
                  <Pill tone={reasonTone(e.reason)}>{e.reason ?? 'manual'}</Pill>
                </td>
                <td className="ui-num">{new Date(e.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<(AnalyticsData & { recentTrialActivity: TrialEvent[] }) | null>(null);
  const [modData, setModData] = useState<ModerationData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      adminFetch<AnalyticsData & { recentTrialActivity: TrialEvent[] }>('/admin/analytics'),
      adminFetch<ModerationData>('/admin/moderation/signals'),
    ])
      .then(([a, m]) => {
        setData(a);
        setModData(m);
      })
      .catch((e) => setError(String(e)));
  }, []);

  return (
    <div className="ui-page">
      <PageHead title="Analytics">Platform usage overview. Read-only, refreshed on load.</PageHead>
      <Note message={error ? { ok: false, text: error } : null} />
      {!data && !error && <EmptyState title="Loading analytics…" />}
      {data && (
        <>
          <Stats data={data} />
          <div className="ui-cols">
            <PlanBars plans={data.orgs.byPlan} />
            <TrialActivity events={data.recentTrialActivity} />
          </div>
          <RecentOrgs orgs={data.recentOrgs} />
          {modData && <Moderation data={modData} />}
        </>
      )}
    </div>
  );
}
