'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Banner, Btn, EmptyState, FormField, ReasonField, Section, Select, TextBox } from '@/components/ui';
import { PAUSE_TYPES, type Org, type OrgCtx, type TrialEvent } from './types';

type TrialInfo = { events: TrialEvent[]; daysRemaining: number | null };

function useTrial(orgId: string) {
  const [info, setInfo] = useState<TrialInfo>({ events: [], daysRemaining: null });
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setInfo(await adminFetch<TrialInfo>(`/admin/orgs/${orgId}/trial`));
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }, [orgId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { ...info, error, reload };
}

function daysLeft(n: number): string {
  if (n <= 0) return 'Ended';
  return n === 1 ? '1 day left' : `${n} days left`;
}

function Summary({ ctx, daysRemaining }: { ctx: OrgCtx; daysRemaining: number | null }) {
  const { org } = ctx;
  return (
    <Section title="This trial">
      <dl className="ui-kv">
        <dt>Current plan</dt>
        <dd style={{ textTransform: 'capitalize' }}>{org.plan}</dd>
        {org.trialEndsAt && (
          <>
            <dt>Trial ends</dt>
            <dd>
              {new Date(org.trialEndsAt).toLocaleDateString()}
              {daysRemaining !== null && (
                <span style={{ marginLeft: 8, color: daysRemaining <= 3 ? '#B42318' : '#067647' }}>
                  {daysLeft(daysRemaining)}
                </span>
              )}
            </dd>
          </>
        )}
      </dl>
    </Section>
  );
}

function PauseTrial({ ctx }: { ctx: OrgCtx }) {
  const { org } = ctx;
  const [reason, setReason] = useState('');
  const [type, setType] = useState('other');

  const pause = async () => {
    if (!reason.trim()) {
      alert('A reason is required to pause the trial.');
      return;
    }
    try {
      const d = await adminFetch<{ org: Org }>(`/admin/orgs/${org.id}/trial/pause`, {
        method: 'POST',
        body: JSON.stringify({ reason, pauseType: type }),
      });
      ctx.patch({ trialPausedAt: d.org.trialPausedAt, trialPausedReason: d.org.trialPausedReason });
      setReason('');
      ctx.notify('Trial paused');
    } catch (e) {
      alert(String(e));
    }
  };
  const resume = async () => {
    if (!confirm(`Resume trial for ${org.name}?`)) return;
    try {
      const d = await adminFetch<{ org: Org }>(`/admin/orgs/${org.id}/trial/resume`, { method: 'POST' });
      ctx.patch(
        { trialPausedAt: null, trialPausedReason: null, trialEndsAt: d.org.trialEndsAt },
        { trialEndsAt: d.org.trialEndsAt },
      );
      ctx.notify('Trial resumed');
    } catch (e) {
      alert(String(e));
    }
  };

  if (org.trialPausedAt) {
    return (
      <Section title="Pause trial">
        <Banner tone="warn">
          <strong>Trial paused.</strong> {org.trialPausedReason}
        </Banner>
        <Btn onClick={() => void resume()}>Resume trial</Btn>
      </Section>
    );
  }
  return (
    <Section title="Pause trial" hint="The clock stops until you resume it.">
      <div className="ui-stack">
        <FormField label="Why is it paused?">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            {PAUSE_TYPES.map((pt) => (
              <option key={pt.value} value={pt.value}>
                {pt.label}
              </option>
            ))}
          </Select>
        </FormField>
        <ReasonField label="Reason for pausing (required)" value={reason} onChange={setReason} />
        <div>
          <Btn disabled={!reason.trim()} onClick={() => void pause()}>
            Pause trial
          </Btn>
        </div>
      </div>
    </Section>
  );
}

function ExtendTrial({ ctx, reload }: { ctx: OrgCtx; reload: () => Promise<void> }) {
  const { org } = ctx;
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');

  const extend = async () => {
    if (!reason.trim()) {
      alert('A reason is required to extend a trial.');
      return;
    }
    const n = parseInt(days, 10);
    if (!n || n < 1) {
      alert('Enter a valid number of days.');
      return;
    }
    try {
      const d = await adminFetch<{ newTrialEnd: string }>(`/admin/orgs/${org.id}/trial/extend`, {
        method: 'POST',
        body: JSON.stringify({ days: n, reason }),
      });
      ctx.patch({ trialEndsAt: d.newTrialEnd }, { trialEndsAt: d.newTrialEnd });
      await reload();
      setReason('');
      ctx.notify(`Trial extended by ${n} days`);
    } catch (e) {
      alert(String(e));
    }
  };

  const reset = async () => {
    if (!reason.trim()) {
      alert('A reason is required to reset a trial.');
      return;
    }
    if (
      !confirm(
        `Reset trial for ${org.name}? A paying (seat) organisation keeps its plan; any other plan goes back to Trial.`,
      )
    )
      return;
    const n = parseInt(days, 10) || 14;
    try {
      const d = await adminFetch<{ newTrialEnd: string; org: { plan: string } }>(`/admin/orgs/${org.id}/trial/reset`, {
        method: 'POST',
        body: JSON.stringify({ days: n, reason }),
      });
      ctx.patch({ trialEndsAt: d.newTrialEnd, plan: d.org.plan }, { trialEndsAt: d.newTrialEnd, plan: d.org.plan });
      await reload();
      setReason('');
      ctx.notify(`Trial reset — ${n} days from now`);
    } catch (e) {
      alert(String(e));
    }
  };

  return (
    <Section title="Extend trial" hint="Add days to the end of the trial, or start it again.">
      <div className="ui-stack">
        <FormField label="Days" width={120}>
          <TextBox type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} />
        </FormField>
        <ReasonField label="Reason (required)" value={reason} onChange={setReason} />
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn disabled={!reason.trim()} onClick={() => void extend()}>
            Extend
          </Btn>
          {ctx.superAdmin && (
            <Btn variant="danger" disabled={!reason.trim()} onClick={() => void reset()}>
              Reset trial
            </Btn>
          )}
        </div>
      </div>
    </Section>
  );
}

function History({ events }: { events: TrialEvent[] }) {
  return (
    <Section title="Trial history">
      {events.length === 0 ? (
        <EmptyState title="Nothing has happened to this trial yet" />
      ) : (
        <div className="ui-stack">
          {events.map((ev) => (
            <div key={ev.id} style={{ fontSize: 13 }}>
              <strong style={{ textTransform: 'capitalize' }}>{ev.eventType}</strong>
              {ev.daysAdded != null && ` (+${ev.daysAdded} days)`}
              <div className="ui-sub">
                {new Date(ev.createdAt).toLocaleDateString()} by {ev.actorRole}
              </div>
              {ev.reason && <div className="ui-sub">{ev.reason}</div>}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

export function TrialTab({ ctx }: { ctx: OrgCtx }) {
  const trial = useTrial(ctx.org.id);
  return (
    <div>
      {trial.error && <Banner tone="bad">{trial.error}</Banner>}
      <Summary ctx={ctx} daysRemaining={trial.daysRemaining} />
      <PauseTrial ctx={ctx} />
      <ExtendTrial ctx={ctx} reload={trial.reload} />
      {!trial.error && <History events={trial.events} />}
    </div>
  );
}
