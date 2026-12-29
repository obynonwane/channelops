'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Field, Result, Section, button, errorText, input, useChange } from '../credit-settings/shared';

type LimitSettings = {
  startPerDay: number;
  growthFactor: number;
  maxPerDay: number;
  softBounceCount: number;
  softBounceDays: number;
  orgLimits: { orgId: string; perDay: number }[];
};

function LimitsSection({ settings, onDone }: { settings: LimitSettings; onDone: () => Promise<void> }) {
  const [start, setStart] = useState(String(settings.startPerDay));
  const [growth, setGrowth] = useState(String(settings.growthFactor));
  const [max, setMax] = useState(String(settings.maxPerDay));
  const [count, setCount] = useState(String(settings.softBounceCount));
  const [days, setDays] = useState(String(settings.softBounceDays));
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const save = () =>
    send('PUT', '/admin/deliverability-settings', {
      startPerDay: Number(start),
      growthFactor: Number(growth),
      maxPerDay: Number(max),
      softBounceCount: Number(count),
      softBounceDays: Number(days),
      reason,
    });
  return (
    <Section
      title="Daily sending limit"
      hint="A new sending domain starts at the first number. Each day it sends, its limit grows by the factor, up to the most. Mail over the limit is held and goes out the next day."
    >
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label="Emails on the first day">
          <input style={input} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Growth each day it sends (times)">
          <input style={input} value={growth} onChange={(e) => setGrowth(e.target.value)} />
        </Field>
        <Field label="Most emails in a day">
          <input style={input} value={max} onChange={(e) => setMax(e.target.value)} />
        </Field>
        <Field label="Soft bounces before an address is blocked">
          <input style={input} value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="Days a soft bounce counts">
          <input style={input} value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Field label="Reason (kept in the audit log)">
          <input style={{ ...input, width: 220 }} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button
          style={{ ...button, opacity: busy || !reason.trim() ? 0.5 : 1 }}
          disabled={busy || !reason.trim()}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
      <Result message={message} />
    </Section>
  );
}

function OrgLimitsSection({ limits, onDone }: { limits: LimitSettings['orgLimits']; onDone: () => Promise<void> }) {
  const [orgId, setOrgId] = useState('');
  const [perDay, setPerDay] = useState('');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const ready = orgId.trim() && Number(perDay) > 0 && reason.trim();
  return (
    <Section
      title="A limit for one organisation"
      hint="Replaces the growing limit for that organisation. Use the organisation id from its page."
    >
      {limits.length > 0 && (
        <ul style={{ margin: '0 0 1rem', paddingLeft: 18, fontSize: 13 }}>
          {limits.map((l) => (
            <li key={l.orgId}>
              {l.orgId}: {l.perDay} a day{' '}
              <button
                style={{ ...button, background: '#6B7280', padding: '2px 8px', marginLeft: 6 }}
                disabled={busy || !reason.trim()}
                onClick={() => void send('DELETE', `/admin/deliverability-settings/orgs/${l.orgId}`, { reason })}
              >
                Remove (needs a reason)
              </button>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label="Organisation id">
          <input style={{ ...input, width: 300 }} value={orgId} onChange={(e) => setOrgId(e.target.value)} />
        </Field>
        <Field label="Emails a day">
          <input style={input} value={perDay} onChange={(e) => setPerDay(e.target.value)} />
        </Field>
        <Field label="Reason (kept in the audit log)">
          <input style={{ ...input, width: 220 }} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button
          style={{ ...button, opacity: busy || !ready ? 0.5 : 1 }}
          disabled={busy || !ready}
          onClick={() =>
            void send('PUT', `/admin/deliverability-settings/orgs/${orgId.trim()}`, {
              perDay: Number(perDay),
              reason,
            })
          }
        >
          Set limit
        </button>
      </div>
      <Result message={message} />
    </Section>
  );
}

export default function DeliverabilitySettingsPage() {
  const [settings, setSettings] = useState<LimitSettings | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSettings(await adminFetch<LimitSettings>('/admin/deliverability-settings'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
    void load();
  }, [load]);

  return (
    <div>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Email sending limits</h1>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#6B7280' }}>
        How many emails a sending domain may send in a day while it builds a good name with mailbox providers. Changes
        take effect on the next send, with no restart. Every change is recorded in the audit log.
        {!superAdmin && ' Only a super admin can change these.'}
      </p>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      {settings && (
        <fieldset disabled={!superAdmin} style={{ border: 'none', padding: 0, margin: 0 }}>
          <LimitsSection key={JSON.stringify(settings)} settings={settings} onDone={load} />
          <OrgLimitsSection limits={settings.orgLimits} onDone={load} />
        </fieldset>
      )}
    </div>
  );
}
