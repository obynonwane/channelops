'use client';

import { useState } from 'react';
import { Banner, Btn, Card, Pill, Tabs } from '@/components/ui';
import { FlagsTab } from './flags-tab';
import { OrgMembersTab } from './members-tab';
import { OverrideHistoryTab } from './override-history-tab';
import { OverviewTab } from './overview-tab';
import { TrialTab } from './trial-tab';
import { TABS, planOf, type OrgCtx, type Tab } from './types';

function BillingTab({ plan }: { plan: string }) {
  return (
    <div className="ui-card-pad">
      <p style={{ margin: '0 0 12px', fontSize: 13.5 }}>
        Plan: <strong style={{ textTransform: 'capitalize' }}>{plan}</strong>
      </p>
      <Banner tone="idle">
        Payments are handled by the payment provider. To give this organisation credits, use{' '}
        <a href="/credit-settings" style={{ color: 'var(--ui-accent)', fontWeight: 650 }}>
          Price and credits
        </a>
        .
      </Banner>
    </div>
  );
}

function TabBody({ tab, ctx }: { tab: Tab; ctx: OrgCtx }) {
  const { org } = ctx;
  if (tab === 'overview') return <OverviewTab ctx={ctx} />;
  if (tab === 'trial') return <TrialTab ctx={ctx} />;
  if (tab === 'billing') return <BillingTab plan={org.plan} />;
  if (tab === 'featureFlags') return <FlagsTab ctx={ctx} />;
  if (tab === 'overrideHistory') return <OverrideHistoryTab orgId={org.id} />;
  return <OrgMembersTab orgId={org.id} memberCount={org.memberCount} />;
}

function Header({ ctx, onClose }: { ctx: OrgCtx; onClose: () => void }) {
  const { org } = ctx;
  const plan = planOf(org.plan);
  return (
    <div className="ui-card-pad" style={{ paddingBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 className="ui-card-title" style={{ fontSize: 17 }}>
            {org.name}
          </h2>
          <div className="ui-mono" style={{ marginTop: 2 }}>
            /{org.slug}
          </div>
        </div>
        <Btn small variant="secondary" aria-label="Close" onClick={onClose}>
          Close
        </Btn>
      </div>
      <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Pill tone={plan.tone}>{plan.label}</Pill>
        {org.emergencyStopActive && <Pill tone="bad">Sends stopped</Pill>}
      </div>
      {org.suspendedAt && (
        <div style={{ marginTop: 12 }}>
          <Banner tone="bad">
            <strong>Suspended</strong> on {new Date(org.suspendedAt).toLocaleDateString()}
            {org.suspendedReason && <div>{org.suspendedReason}</div>}
          </Banner>
        </div>
      )}
    </div>
  );
}

export function DetailPanel(p: Omit<OrgCtx, 'notify'> & { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [message, setMessage] = useState('');
  const ctx: OrgCtx = { org: p.org, superAdmin: p.superAdmin, patch: p.patch, notify: setMessage };
  return (
    <Card>
      <Header ctx={ctx} onClose={p.onClose} />
      {message && (
        <div className="ui-card-pad" style={{ paddingTop: 0, paddingBottom: 0 }}>
          <Banner tone={/Error|failed/.test(message) ? 'bad' : 'good'}>{message}</Banner>
        </div>
      )}
      <Tabs tabs={TABS} value={tab} onChange={(t) => (setTab(t), setMessage(''))} />
      <TabBody tab={tab} ctx={ctx} />
    </Card>
  );
}
