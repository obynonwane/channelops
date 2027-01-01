'use client';

import { useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Btn, FieldGrid, FormField, Note, ReasonField, Section, Select, TextArea, TextBox } from '@/components/ui';
import { OrgEmailSending } from './email-sending';
import { DangerZone } from './danger-zone';
import { SupportAccess } from './support-access';
import { ASSIGNABLE_PLANS, PLANS, type OrgCtx } from './types';

const LIMITS = [
  { label: 'Channel limit', key: 'channels', placeholder: 'e.g. 500' },
  { label: 'Seat limit', key: 'seats', placeholder: 'e.g. 50' },
  { label: 'Space limit', key: 'spaces', placeholder: 'e.g. 20' },
] as const;

type Limits = { channels: string; seats: string; spaces: string };

type BodyInput = {
  org: OrgCtx['org'];
  superAdmin: boolean;
  plan: string;
  limits: Limits;
  overrideReason: string;
  expiry: string;
  reason: string;
};

function limitBody(limits: Limits): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (limits.channels !== '') body['planOverrideChannels'] = Number(limits.channels) || null;
  if (limits.seats !== '') body['planOverrideSeats'] = Number(limits.seats) || null;
  if (limits.spaces !== '') body['planOverrideSpaces'] = Number(limits.spaces) || null;
  return body;
}

function buildBody(i: BodyInput): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (i.plan !== i.org.plan) body['plan'] = i.plan;
  if (i.superAdmin) {
    Object.assign(body, limitBody(i.limits));
    if (i.overrideReason) body['planOverrideReason'] = i.overrideReason;
    if (i.expiry) body['planOverrideExpiresAt'] = i.expiry;
  }
  if (i.reason) body['reason'] = i.reason;
  return body;
}

function LimitOverrides(p: {
  limits: Limits;
  setLimits: (l: Limits) => void;
  reason: string;
  setReason: (v: string) => void;
  expiry: string;
  setExpiry: (v: string) => void;
}) {
  return (
    <Section title="Limit overrides" hint="Leave a box blank to keep the plan default.">
      <FieldGrid>
        {LIMITS.map(({ label, key, placeholder }) => (
          <FormField key={key} label={label}>
            <TextBox
              type="number"
              value={p.limits[key]}
              placeholder={placeholder}
              onChange={(e) => p.setLimits({ ...p.limits, [key]: e.target.value })}
            />
          </FormField>
        ))}
        <FormField label="Override expiry (optional)">
          <TextBox type="date" value={p.expiry} onChange={(e) => p.setExpiry(e.target.value)} />
        </FormField>
        <FormField label="Override reason" wide>
          <TextArea
            rows={2}
            placeholder="e.g. Sales commitment"
            value={p.reason}
            onChange={(e) => p.setReason(e.target.value)}
          />
        </FormField>
      </FieldGrid>
    </Section>
  );
}

function PlanForm({ ctx }: { ctx: OrgCtx }) {
  const { org, superAdmin } = ctx;
  const [plan, setPlan] = useState(org.plan);
  const [limits, setLimits] = useState<Limits>({ channels: '', seats: '', spaces: '' });
  const [overrideReason, setOverrideReason] = useState('');
  const [expiry, setExpiry] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = buildBody({ org, superAdmin, plan, limits, overrideReason, expiry, reason });
      await adminFetch(`/admin/orgs/${org.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      ctx.patch({ plan });
      ctx.notify('Changes saved');
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Section title="Plan">
        <FormField label="Change plan to">
          <Select value={plan} onChange={(e) => setPlan(e.target.value)}>
            {Object.entries(PLANS)
              .filter(([p]) => ASSIGNABLE_PLANS.includes(p) || p === org.plan)
              .map(([p, b]) => (
                <option key={p} value={p}>
                  {b.label}
                </option>
              ))}
          </Select>
        </FormField>
      </Section>
      {superAdmin && (
        <LimitOverrides
          limits={limits}
          setLimits={setLimits}
          reason={overrideReason}
          setReason={setOverrideReason}
          expiry={expiry}
          setExpiry={setExpiry}
        />
      )}
      <Section title="Save">
        <ReasonField value={reason} onChange={setReason} label="Reason (optional, kept in the audit log)" />
        <div style={{ marginTop: 12 }}>
          <Btn disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save changes'}
          </Btn>
        </div>
        <Note message={error ? { ok: false, text: error } : null} />
      </Section>
    </>
  );
}

export function OverviewTab({ ctx }: { ctx: OrgCtx }) {
  return (
    <div>
      <Section title="Email sending">
        <OrgEmailSending orgId={ctx.org.id} />
      </Section>
      <PlanForm ctx={ctx} />
      <SupportAccess org={ctx.org} />
      {ctx.superAdmin && <DangerZone ctx={ctx} />}
    </div>
  );
}
