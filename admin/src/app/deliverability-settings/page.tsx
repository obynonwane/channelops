'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Field, Result, Section, button, errorText, input, useChange, whyOff } from '../credit-settings/shared';

type LimitSettings = {
  startPerDay: number;
  growthFactor: number;
  maxPerDay: number;
  softBounceCount: number;
  softBounceDays: number;
  warnBounceRate: number;
  warnComplaintRate: number;
  pauseBounceRate: number;
  pauseComplaintRate: number;
  minSends: number;
  autoPause: boolean;
  recipients: string[];
  orgLimits: { orgId: string; perDay: number }[];
};

function SaveBar(p: { reason: string; setReason: (v: string) => void; busy: boolean; onSave: () => void }) {
  const off = p.busy || !p.reason.trim();
  return (
    <>
      <Field label="Reason (kept in the audit log)">
        <input style={{ ...input, width: 220 }} value={p.reason} onChange={(e) => p.setReason(e.target.value)} />
      </Field>
      <button
        style={{ ...button, opacity: off ? 0.5 : 1 }}
        disabled={off}
        title={whyOff({ busy: p.busy, ready: !!p.reason.trim() })}
        onClick={p.onSave}
      >
        Save
      </button>
    </>
  );
}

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
        <SaveBar reason={reason} setReason={setReason} busy={busy} onSave={() => void save()} />
      </div>
      <Result message={message} />
    </Section>
  );
}

function AlertsSection({ settings, onDone }: { settings: LimitSettings; onDone: () => Promise<void> }) {
  const [warnBounce, setWarnBounce] = useState(String(settings.warnBounceRate));
  const [warnComplaint, setWarnComplaint] = useState(String(settings.warnComplaintRate));
  const [pauseBounce, setPauseBounce] = useState(String(settings.pauseBounceRate));
  const [pauseComplaint, setPauseComplaint] = useState(String(settings.pauseComplaintRate));
  const [minSends, setMinSends] = useState(String(settings.minSends));
  const [autoPause, setAutoPause] = useState(settings.autoPause);
  const [recipients, setRecipients] = useState(settings.recipients.join(', '));
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const save = () =>
    send('PUT', '/admin/deliverability-settings', {
      warnBounceRate: Number(warnBounce),
      warnComplaintRate: Number(warnComplaint),
      pauseBounceRate: Number(pauseBounce),
      pauseComplaintRate: Number(pauseComplaint),
      minSends: Number(minSends),
      autoPause,
      recipients: recipients
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      reason,
    });
  return (
    <Section
      title="Alerts and pausing"
      hint="Rates are the share of the last 7 days of emails that bounced or were reported as spam. They are judged only after the minimum number of emails."
    >
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label="Warn at bounces (%)">
          <input style={input} value={warnBounce} onChange={(e) => setWarnBounce(e.target.value)} />
        </Field>
        <Field label="Warn at spam reports (%)">
          <input style={input} value={warnComplaint} onChange={(e) => setWarnComplaint(e.target.value)} />
        </Field>
        <Field label="Pause at bounces (%)">
          <input style={input} value={pauseBounce} onChange={(e) => setPauseBounce(e.target.value)} />
        </Field>
        <Field label="Pause at spam reports (%)">
          <input style={input} value={pauseComplaint} onChange={(e) => setPauseComplaint(e.target.value)} />
        </Field>
        <Field label="Minimum emails before judging">
          <input style={input} value={minSends} onChange={(e) => setMinSends(e.target.value)} />
        </Field>
        <Field label="Pause by itself at the pause rate">
          <select style={input} value={String(autoPause)} onChange={(e) => setAutoPause(e.target.value === 'true')}>
            <option value="true">On</option>
            <option value="false">Off: only alert</option>
          </select>
        </Field>
        <Field label="Staff emailed on an alert (commas)">
          <input style={{ ...input, width: 300 }} value={recipients} onChange={(e) => setRecipients(e.target.value)} />
        </Field>
        <SaveBar reason={reason} setReason={setReason} busy={busy} onSave={() => void save()} />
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
          title={whyOff({ busy, ready: !!ready })}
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
          <AlertsSection key={`alerts-${JSON.stringify(settings)}`} settings={settings} onDone={load} />
          <OrgLimitsSection limits={settings.orgLimits} onDone={load} />
        </fieldset>
      )}
    </div>
  );
}
