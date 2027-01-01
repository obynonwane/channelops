'use client';

import { useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { Btn, Card, FormField, Note, Pill, TextArea, TextBox, type Tone } from '@/components/ui';

export type BotRequest = {
  id: string;
  orgId: string;
  orgName: string;
  platform: 'telegram' | 'slack';
  status: 'pending' | 'fulfilled' | 'rejected' | 'cancelled';
  botDisplayName: string;
  botUsername: string;
  notes: string;
  adminNotes: string;
  requestedAt: string;
};

const STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: 'warn', label: 'Waiting' },
  fulfilled: { tone: 'good', label: 'Done' },
  rejected: { tone: 'bad', label: 'Rejected' },
  cancelled: { tone: 'idle', label: 'Cancelled' },
};

export function plainError(e: unknown, fallback: string): string {
  const text = e instanceof Error ? e.message : '';
  try {
    const parsed = JSON.parse(text) as { error?: unknown };
    if (typeof parsed.error === 'string') return parsed.error;
  } catch {
    if (text && !text.startsWith('{')) return text;
  }
  return fallback;
}

type Keys = { botToken: string; clientId: string; clientSecret: string; signingSecret: string; adminNotes: string };
const EMPTY: Keys = { botToken: '', clientId: '', clientSecret: '', signingSecret: '', adminNotes: '' };

function Field({
  name,
  text,
  values,
  set,
  secret = false,
}: {
  name: keyof Keys;
  text: string;
  values: Keys;
  set: (next: Keys) => void;
  secret?: boolean;
}) {
  return (
    <FormField label={text}>
      <TextBox
        type={secret ? 'password' : 'text'}
        autoComplete="new-password"
        value={values[name]}
        onChange={(e) => set({ ...values, [name]: e.target.value })}
      />
    </FormField>
  );
}

function FulfilForm({ request, onDone }: { request: BotRequest; onDone: () => void }) {
  const [values, setValues] = useState<Keys>(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const slack = request.platform === 'slack';

  async function submit() {
    setBusy(true);
    setError('');
    const body = slack
      ? {
          platform: 'slack',
          clientId: values.clientId,
          clientSecret: values.clientSecret,
          signingSecret: values.signingSecret,
          adminNotes: values.adminNotes,
        }
      : { platform: 'telegram', botToken: values.botToken, adminNotes: values.adminNotes };
    try {
      await adminFetch(`/admin/managed-requests/${request.id}/fulfil`, { method: 'POST', body: JSON.stringify(body) });
      onDone();
    } catch (e) {
      setError(plainError(e, 'Could not finish this request.'));
    }
    setBusy(false);
  }

  return (
    <div className="ui-stack" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #EFECE7' }}>
      <p className="ui-sub" style={{ margin: 0 }}>
        {slack
          ? `Make the Slack app "${request.botDisplayName}" at api.slack.com/apps, set its name and picture, then paste its keys from Basic Information. The customer installs it from their Integrations page.`
          : `Make @${request.botUsername} with BotFather, set its name and picture, then paste the token.`}
      </p>
      {slack ? (
        <>
          <Field name="clientId" text="Client ID" values={values} set={setValues} />
          <Field name="clientSecret" text="Client Secret" values={values} set={setValues} secret />
          <Field name="signingSecret" text="Signing Secret" values={values} set={setValues} secret />
        </>
      ) : (
        <Field name="botToken" text="Bot token" values={values} set={setValues} secret />
      )}
      <FormField label="Note for the customer (optional)">
        <TextArea
          rows={3}
          value={values.adminNotes}
          onChange={(e) => setValues({ ...values, adminNotes: e.target.value })}
        />
      </FormField>
      <Note message={error ? { ok: false, text: error } : null} />
      <div>
        <Btn disabled={busy} onClick={() => void submit()}>
          Finish and tell the customer
        </Btn>
      </div>
    </div>
  );
}

function RejectForm({ request, onDone }: { request: BotRequest; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await adminFetch(`/admin/managed-requests/${request.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ adminNotes: reason }),
      });
      onDone();
    } catch (e) {
      setError(plainError(e, 'Could not reject this request.'));
    }
    setBusy(false);
  }

  return (
    <div className="ui-stack" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #EFECE7' }}>
      <FormField label="Reason (the customer will read this)">
        <TextArea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      <Note message={error ? { ok: false, text: error } : null} />
      <div>
        <Btn variant="danger-solid" disabled={!reason.trim() || busy} onClick={() => void submit()}>
          Reject and tell the customer
        </Btn>
      </div>
    </div>
  );
}

export function RequestCard({ request, onDone }: { request: BotRequest; onDone: () => void }) {
  const [panel, setPanel] = useState<'fulfil' | 'reject' | null>(null);
  const status = STATUS[request.status] ?? STATUS['cancelled']!;
  const done = () => {
    setPanel(null);
    onDone();
  };
  const toggle = (next: 'fulfil' | 'reject') => setPanel(panel === next ? null : next);
  return (
    <Card>
      <div className="ui-card-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h3 className="ui-card-title">{request.botDisplayName}</h3>
            <p className="ui-sub">
              {request.orgName} · {request.platform === 'slack' ? 'Slack app' : `Telegram bot @${request.botUsername}`}{' '}
              · {new Date(request.requestedAt).toLocaleDateString()}
            </p>
          </div>
          <div>
            <Pill tone={status.tone}>{status.label}</Pill>
          </div>
        </div>
        {request.notes && <p style={{ margin: '10px 0 0', fontSize: 13.5 }}>Customer note: {request.notes}</p>}
        {request.adminNotes && <p style={{ margin: '6px 0 0', fontSize: 13.5 }}>Our note: {request.adminNotes}</p>}
        {request.status === 'pending' && (
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <Btn onClick={() => toggle('fulfil')}>Set it up</Btn>
            <Btn variant="secondary" onClick={() => toggle('reject')}>
              Reject
            </Btn>
          </div>
        )}
        {panel === 'fulfil' && <FulfilForm request={request} onDone={done} />}
        {panel === 'reject' && <RejectForm request={request} onDone={done} />}
      </div>
    </Card>
  );
}
