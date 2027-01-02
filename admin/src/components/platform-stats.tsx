import { Card, EmptyState, Stat } from './ui';

export type AnalyticsData = {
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

const PLAN_ORDER = ['trial', 'seat'];
const planRank = (plan: string) => (PLAN_ORDER.includes(plan) ? PLAN_ORDER.indexOf(plan) : PLAN_ORDER.length);

export function Stats({ data }: { data: AnalyticsData }) {
  const { orgs } = data;
  const conversion = orgs.total > 0 ? `${Math.round((orgs.paid / orgs.total) * 100)}% conversion` : undefined;
  return (
    <div className="ui-stats">
      <Stat label="Total orgs" value={orgs.total} />
      <Stat label="Paid orgs" value={orgs.paid} sub={conversion} />
      <Stat label="On trial" value={orgs.trial} />
      <Stat label="Total users" value={data.users.total} />
      <Stat label="Suspended" value={orgs.suspended} alert={orgs.suspended > 0} />
      <Stat label="Emergency stop" value={orgs.emergencyStop} alert={orgs.emergencyStop > 0} />
    </div>
  );
}

export function PlanBars({ plans }: { plans: { plan: string; count: number }[] }) {
  const sorted = [...plans].sort((a, b) => planRank(a.plan) - planRank(b.plan));
  const max = Math.max(...sorted.map((p) => p.count), 1);
  return (
    <Card title="Orgs by plan">
      {sorted.length === 0 ? (
        <EmptyState title="No org data yet" />
      ) : (
        <div className="ui-card-pad">
          {sorted.map((p) => (
            <div key={p.plan} className="ui-bar-row">
              <div>
                <strong style={{ textTransform: 'capitalize' }}>{p.plan}</strong>
                <span className="ui-sub">{p.count}</span>
              </div>
              <div className="ui-bar">
                <span style={{ width: `${(p.count / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
