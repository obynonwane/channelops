'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Btn, EmptyState, FieldGrid, Note, PageHead, Select, Table, TextArea, TextBox } from '@/components/ui';
import { Field, Result, SaveFooter, Section, errorText, useChange, whyOff } from '../credit-settings/shared';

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
      footer={<SaveFooter reason={reason} setReason={setReason} busy={busy} onSave={() => void save()} />}
    >
      <FieldGrid>
        <Field label="Emails on the first day">
          <TextBox value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Growth each day it sends (times)">
          <TextBox value={growth} onChange={(e) => setGrowth(e.target.value)} />
        </Field>
        <Field label="Most emails in a day">
          <TextBox value={max} onChange={(e) => setMax(e.target.value)} />
        </Field>
        <Field label="Soft bounces before an address is blocked">
          <TextBox value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="Days a soft bounce counts">
          <TextBox value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
      </FieldGrid>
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
  const [recipients, setRecipients] = useState(settings.recipients.join('\n'));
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
        .split(/[,\n]/)
        .map((a) => a.trim())
        .filter(Boolean),
      reason,
    });
  return (
    <Section
      title="Alerts and pausing"
      hint="Rates are the share of the last 7 days of emails that bounced or were reported as spam. They are judged only after the minimum number of emails."
      footer={<SaveFooter reason={reason} setReason={setReason} busy={busy} onSave={() => void save()} />}
    >
      <FieldGrid>
        <Field label="Warn at bounces (%)">
          <TextBox value={warnBounce} onChange={(e) => setWarnBounce(e.target.value)} />
        </Field>
        <Field label="Warn at spam reports (%)">
          <TextBox value={warnComplaint} onChange={(e) => setWarnComplaint(e.target.value)} />
        </Field>
        <Field label="Pause at bounces (%)">
          <TextBox value={pauseBounce} onChange={(e) => setPauseBounce(e.target.value)} />
        </Field>
        <Field label="Pause at spam reports (%)">
          <TextBox value={pauseComplaint} onChange={(e) => setPauseComplaint(e.target.value)} />
        </Field>
        <Field label="Minimum emails before judging">
          <TextBox value={minSends} onChange={(e) => setMinSends(e.target.value)} />
        </Field>
        <Field label="Pause by itself at the pause rate">
          <Select value={String(autoPause)} onChange={(e) => setAutoPause(e.target.value === 'true')}>
            <option value="true">On</option>
            <option value="false">Off: only alert</option>
          </Select>
        </Field>
        <Field label="Staff emailed on an alert" hint="One email address per line, or separated by commas" wide>
          <TextArea rows={3} value={recipients} onChange={(e) => setRecipients(e.target.value)} />
        </Field>
      </FieldGrid>
      <Result message={message} />
    </Section>
  );
}

function OrgLimitRow(p: {
  limit: LimitSettings['orgLimits'][number];
  busy: boolean;
  reason: string;
  remove: (id: string) => void;
}) {
  return (
    <tr className="ui-tr">
      <td className="ui-mono">{p.limit.orgId}</td>
      <td className="ui-num">{p.limit.perDay} a day</td>
      <td style={{ textAlign: 'right' }}>
        <Btn
          variant="secondary"
          small
          disabled={p.busy || !p.reason.trim()}
          title={whyOff({ busy: p.busy, ready: !!p.reason.trim() })}
          onClick={() => p.remove(p.limit.orgId)}
        >
          Remove
        </Btn>
      </td>
    </tr>
  );
}

function OrgLimitsSection({ limits, onDone }: { limits: LimitSettings['orgLimits']; onDone: () => Promise<void> }) {
  const [orgId, setOrgId] = useState('');
  const [perDay, setPerDay] = useState('');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone, () => setReason(''));
  const ready = Boolean(orgId.trim() && Number(perDay) > 0);
  return (
    <Section
      title="A limit for one organisation"
      hint="Replaces the growing limit for that organisation. Use the organisation id from its page."
      footer={
        <SaveFooter
          reason={reason}
          setReason={setReason}
          busy={busy}
          ready={ready}
          label="Set limit"
          onSave={() =>
            void send('PUT', `/admin/deliverability-settings/orgs/${orgId.trim()}`, {
              perDay: Number(perDay),
              reason,
            })
          }
        />
      }
    >
      <FieldGrid>
        <Field label="Organisation id">
          <TextBox value={orgId} onChange={(e) => setOrgId(e.target.value)} />
        </Field>
        <Field label="Emails a day">
          <TextBox value={perDay} onChange={(e) => setPerDay(e.target.value)} />
        </Field>
      </FieldGrid>
      <Result message={message} />
      {limits.length === 0 ? (
        <EmptyState title="No organisation has its own limit">Every organisation follows the growing limit.</EmptyState>
      ) : (
        <Table headers={['Organisation', 'Limit', '']}>
          {limits.map((l) => (
            <OrgLimitRow
              key={l.orgId}
              limit={l}
              busy={busy}
              reason={reason}
              remove={(id) => void send('DELETE', `/admin/deliverability-settings/orgs/${id}`, { reason })}
            />
          ))}
        </Table>
      )}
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
    <div className="ui-page">
      <PageHead title="Email sending limits">
        How many emails a sending domain may send in a day while it builds a good name with mailbox providers. Changes
        take effect on the next send, with no restart. Every change is recorded in the audit log.
        {!superAdmin && ' Only a super admin can change these.'}
      </PageHead>
      {error && <Note message={{ ok: false, text: error }} />}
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
