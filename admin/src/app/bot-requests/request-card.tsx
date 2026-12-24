'use client';

import { useState } from 'react';
import { adminFetch } from '@/lib/admin-fetch';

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

const STATUS: Record<string, { bg: string; color: string; label: string }> = {
  pending: { bg: '#FEF3C7', color: '#92400E', label: 'Waiting' },
  fulfilled: { bg: '#D1FAE5', color: '#065F46', label: 'Done' },
  rejected: { bg: '#FEE2E2', color: '#991B1B', label: 'Rejected' },
  cancelled: { bg: '#F3F4F6', color: '#6B7280', label: 'Cancelled' },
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

const input = {
  width: '100%',
  padding: '8px 10px',
  border: '1px solid #D1D5DB',
  borderRadius: 8,
  fontSize: 13,
} as const;
const label = { display: 'block', fontSize: 12, color: '#6B7280', marginBottom: 4 } as const;
const button = {
  padding: '8px 14px',
  borderRadius: 8,
  border: 'none',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
} as const;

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
    <label style={{ display: 'block', marginBottom: 10 }}>
      <span style={label}>{text}</span>
      <input
        style={input}
        type={secret ? 'password' : 'text'}
        autoComplete="new-password"
        value={values[name]}
        onChange={(e) => set({ ...values, [name]: e.target.value })}
      />
    </label>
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
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #F3F4F6' }}>
      <p style={{ fontSize: 12, color: '#6B7280', margin: '0 0 10px' }}>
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
      <Field name="adminNotes" text="Note for the customer (optional)" values={values} set={setValues} />
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={submit}
        style={{ ...button, background: '#C84000', color: '#fff', opacity: busy ? 0.6 : 1 }}
      >
        Finish and tell the customer
      </button>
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
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #F3F4F6' }}>
      <label style={{ display: 'block', marginBottom: 10 }}>
        <span style={label}>Reason (the customer will read this)</span>
        <input style={input} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
      <button
        type="button"
        disabled={!reason.trim() || busy}
        onClick={submit}
        style={{ ...button, background: '#991B1B', color: '#fff', opacity: reason.trim() ? 1 : 0.5 }}
      >
        Reject and tell the customer
      </button>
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
    <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 18, marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0F0E0C' }}>{request.botDisplayName}</p>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#6B7280' }}>
            {request.orgName} · {request.platform === 'slack' ? 'Slack app' : `Telegram bot @${request.botUsername}`} ·{' '}
            {new Date(request.requestedAt).toLocaleDateString()}
          </p>
        </div>
        <span
          style={{
            alignSelf: 'flex-start',
            fontSize: 11,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 20,
            background: status.bg,
            color: status.color,
          }}
        >
          {status.label}
        </span>
      </div>
      {request.notes && (
        <p style={{ margin: '10px 0 0', fontSize: 13, color: '#374151' }}>Customer note: {request.notes}</p>
      )}
      {request.adminNotes && (
        <p style={{ margin: '6px 0 0', fontSize: 13, color: '#374151' }}>Our note: {request.adminNotes}</p>
      )}
      {request.status === 'pending' && (
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button
            type="button"
            onClick={() => toggle('fulfil')}
            style={{ ...button, background: '#0F0E0C', color: '#fff' }}
          >
            Set it up
          </button>
          <button
            type="button"
            onClick={() => toggle('reject')}
            style={{ ...button, background: '#F3F4F6', color: '#374151' }}
          >
            Reject
          </button>
        </div>
      )}
      {panel === 'fulfil' && <FulfilForm request={request} onDone={done} />}
      {panel === 'reject' && <RejectForm request={request} onDone={done} />}
    </div>
  );
}
