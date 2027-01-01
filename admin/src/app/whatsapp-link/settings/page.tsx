'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { errorText, useChange, whyOff } from '../../credit-settings/shared';
import { Btn, Card, Group, LabelledField, Note, PageHead, Pill, SettingRow, WlStyles } from '../ui';

type Setting = {
  name: string;
  kind: string;
  group: string;
  label: string;
  hint: string;
  fallback: string;
  value: string;
};
type OrgRow = {
  orgId: string;
  orgName: string | null;
  enabled: boolean | null;
  overrides: { name: string; value: string }[];
};
type Answer = { enabledGlobal: boolean; settings: Setting[]; orgs: OrgRow[] };
type Send = ReturnType<typeof useChange>['send'];

const BASE = '/admin/whatsapp-linked';
const GROUPS = ['Volume', 'Pace', 'Quiet hours', 'When it goes wrong', 'Housekeeping'];
const REASON = 'Reason (kept in the audit log)';

function ReasonInput(p: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <LabelledField label={p.label ?? REASON} width={300}>
      <input className="wl-input" value={p.value} onChange={(e) => p.onChange(e.target.value)} />
    </LabelledField>
  );
}

function SaveButton(p: { label: string; busy: boolean; ready: boolean; onClick: () => void }) {
  return (
    <Btn disabled={p.busy || !p.ready} title={whyOff({ busy: p.busy, ready: p.ready })} onClick={p.onClick}>
      {p.label}
    </Btn>
  );
}

function SwitchCard({ on, onDone }: { on: boolean; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  return (
    <Card
      title="Switch for everyone"
      hint="The method also needs the deploy setting on the server. An organisation's own switch, further down, decides for that organisation when it has one."
      footer={
        <>
          <Note message={message} />
          <div style={{ flex: 1 }} />
          <ReasonInput value={reason} onChange={setReason} />
          <SaveButton
            label={on ? 'Turn off' : 'Turn on'}
            busy={busy}
            ready={!!reason.trim()}
            onClick={() => void send('PUT', `${BASE}/switch`, { enabled: !on, reason })}
          />
        </>
      }
    >
      <div className="wl-card-pad">
        <Pill tone={on ? 'good' : 'idle'}>{on ? 'On' : 'Off'}</Pill>{' '}
        <span style={{ fontSize: 14, marginLeft: 6 }}>
          {on
            ? 'On for every organisation without its own switch'
            : 'Off for every organisation without its own switch'}
        </span>
      </div>
    </Card>
  );
}

function SettingInput({
  setting,
  value,
  onChange,
}: {
  setting: Setting;
  value: string;
  onChange: (v: string) => void;
}) {
  if (setting.kind === 'bool') {
    return (
      <select className="wl-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="true">On</option>
        <option value="false">Off</option>
      </select>
    );
  }
  return <input className="wl-input" value={value} onChange={(e) => onChange(e.target.value)} />;
}

function DefaultsCard({ settings, onDone }: { settings: Setting[]; onDone: () => Promise<void> }) {
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const changed = Object.keys(edited).filter((n) => edited[n] !== settings.find((s) => s.name === n)?.value);
  const save = () =>
    void send('PUT', `${BASE}/settings`, {
      values: Object.fromEntries(changed.map((n) => [n, edited[n]])),
      reason,
    }).then((ok) => ok && setEdited({}));
  return (
    <Card
      title="Limits for every organisation"
      hint="These are the defaults. They take effect on the next send, with no restart. An organisation can have its own value further down."
      footer={
        <>
          <Note message={message} />
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: 13, color: '#6B6862', alignSelf: 'center' }}>
            {changed.length === 0
              ? 'No changes yet'
              : `${changed.length} ${changed.length === 1 ? 'change' : 'changes'}`}
          </span>
          <ReasonInput value={reason} onChange={setReason} />
          <SaveButton label="Save" busy={busy} ready={changed.length > 0 && !!reason.trim()} onClick={save} />
        </>
      }
    >
      <div className="wl-card-body">
        {GROUPS.map((group) => (
          <div key={group}>
            <Group title={group} />
            {settings
              .filter((s) => s.group === group)
              .map((s) => (
                <SettingRow key={s.name} label={s.label} hint={s.hint}>
                  <SettingInput
                    setting={s}
                    value={edited[s.name] ?? s.value}
                    onChange={(v) => setEdited({ ...edited, [s.name]: v })}
                  />
                </SettingRow>
              ))}
          </div>
        ))}
      </div>
    </Card>
  );
}

function OrgName({ org }: { org: OrgRow }) {
  return (
    <div className="wl-org-name">
      {org.orgName ?? 'This organisation no longer exists'}
      <div className="wl-org-id">{org.orgId}</div>
    </div>
  );
}

function OrgState({ enabled }: { enabled: boolean | null }) {
  if (enabled === null) return <Pill tone="idle">Follows everyone</Pill>;
  return enabled ? <Pill tone="good">Switched on</Pill> : <Pill tone="bad">Switched off</Pill>;
}

type OrgShared = { send: Send; busy: boolean; reason: string; settings: Setting[] };

function OrgRows({ orgs, s }: { orgs: OrgRow[]; s: OrgShared }) {
  const label = (name: string) => s.settings.find((x) => x.name === name)?.label ?? name;
  if (orgs.length === 0) return <div className="wl-empty">No organisation has its own switch or values yet.</div>;
  return (
    <div className="wl-orgs wl-scroll">
      {orgs.map((o) => (
        <div key={o.orgId} className="wl-org">
          <OrgName org={o} />
          <OrgState enabled={o.enabled} />
          {o.overrides.map((v) => (
            <span key={v.name} className="wl-chip">
              {label(v.name)}: <strong>{v.value}</strong>
              <button
                type="button"
                disabled={s.busy || !s.reason.trim()}
                title={whyOff({ busy: s.busy, ready: !!s.reason.trim() })}
                onClick={() =>
                  void s.send('DELETE', `${BASE}/orgs/${o.orgId}/settings/${v.name}`, { reason: s.reason })
                }
              >
                Remove
              </button>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

const SWITCH_CHOICES = [
  { value: 'on', label: 'On for this organisation' },
  { value: 'off', label: 'Off for this organisation' },
  { value: 'follow', label: 'Follow the switch for everyone' },
];

function OrgForm({ s }: { s: OrgShared }) {
  const [orgId, setOrgId] = useState('');
  const [what, setWhat] = useState('switch');
  const [choice, setChoice] = useState('on');
  const [value, setValue] = useState('');
  const ready = !!orgId.trim() && !!s.reason.trim() && (what === 'switch' || !!value.trim());
  const save = () => {
    const enabled = choice === 'follow' ? null : choice === 'on';
    if (what === 'switch') return s.send('PUT', `${BASE}/orgs/${orgId.trim()}/switch`, { enabled, reason: s.reason });
    return s.send('PUT', `${BASE}/orgs/${orgId.trim()}/settings/${what}`, { value, reason: s.reason });
  };
  return (
    <>
      <LabelledField label="Organisation id" width={320}>
        <input className="wl-input" value={orgId} onChange={(e) => setOrgId(e.target.value)} />
      </LabelledField>
      <LabelledField label="What to change" width={260}>
        <select className="wl-select" value={what} onChange={(e) => setWhat(e.target.value)}>
          <option value="switch">The switch</option>
          {s.settings.map((x) => (
            <option key={x.name} value={x.name}>
              {x.label}
            </option>
          ))}
        </select>
      </LabelledField>
      {what === 'switch' ? (
        <LabelledField label="Switch" width={230}>
          <select className="wl-select" value={choice} onChange={(e) => setChoice(e.target.value)}>
            {SWITCH_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </LabelledField>
      ) : (
        <LabelledField label="Value" width={120}>
          <input className="wl-input" value={value} onChange={(e) => setValue(e.target.value)} />
        </LabelledField>
      )}
      <SaveButton label="Save for this organisation" busy={s.busy} ready={ready} onClick={() => void save()} />
    </>
  );
}

function OrgCard({ answer, onDone }: { answer: Answer; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const shared: OrgShared = { send, busy, reason, settings: answer.settings };
  return (
    <Card
      title="One organisation"
      hint="Switch the method on for a single organisation, or give it its own value for a limit. Copy the organisation id from its page."
      footer={
        <>
          <ReasonInput
            value={reason}
            onChange={setReason}
            label="Reason for the change below (kept in the audit log)"
          />
          <OrgForm s={shared} />
        </>
      }
    >
      <div className="wl-card-body">
        <OrgRows orgs={answer.orgs} s={shared} />
        {message && (
          <div style={{ paddingBottom: 14 }}>
            <Note message={message} />
          </div>
        )}
      </div>
    </Card>
  );
}

function Page({ children, superAdmin }: { children: ReactNode; superAdmin: boolean }) {
  return (
    <div className="wl-page">
      <WlStyles />
      <PageHead title="WhatsApp linked phone limits">
        Who may use the linked-phone method and how slowly it sends. Every change is recorded in the audit log.
        {!superAdmin && ' Only a super admin can change these.'}
      </PageHead>
      {children}
    </div>
  );
}

export default function WhatsappLinkSettingsPage() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [superAdmin, setSuperAdmin] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setAnswer(await adminFetch<Answer>(`${BASE}/settings`));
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
    <Page superAdmin={superAdmin}>
      {error && <p className="wl-note wl-err">{error}</p>}
      {answer && (
        <fieldset disabled={!superAdmin} style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
          <SwitchCard key={`sw-${answer.enabledGlobal}`} on={answer.enabledGlobal} onDone={load} />
          <DefaultsCard key={JSON.stringify(answer.settings)} settings={answer.settings} onDone={load} />
          <OrgCard answer={answer} onDone={load} />
        </fieldset>
      )}
    </Page>
  );
}
