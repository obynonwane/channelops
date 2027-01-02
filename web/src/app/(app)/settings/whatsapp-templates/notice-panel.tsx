'use client';

import { useState } from 'react';

type Props = {
  base: string;
  connectionId: string;
  hasAccountId: boolean;
  hasNotice: boolean;
  onChanged: () => void;
};

const box = {
  background: 'var(--surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 8,
  padding: '16px 18px',
  marginBottom: '1rem',
};
const button = {
  padding: '7px 16px',
  background: 'var(--color-brand)',
  color: 'var(--surface)',
  border: 'none',
  borderRadius: 6,
  fontSize: 13,
  cursor: 'pointer',
} as const;

async function send(url: string, method: string, body?: unknown): Promise<string> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.ok) return '';
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return data.error || 'That did not work. Please try again.';
  } catch {
    return 'We could not reach the server. Please try again.';
  }
}

export default function NoticePanel({ base, connectionId, hasAccountId, hasNotice, onChanged }: Props) {
  const [accountId, setAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError('');
    const problem = await action();
    setBusy(false);
    if (problem) setError(problem);
    else onChanged();
  }

  const saveAccountId = () =>
    run(() =>
      send(`${base}/api/connectors/whatsapp/connections/${connectionId}`, 'PATCH', { wabaId: accountId.trim() }),
    );
  const createNotice = () => run(() => send(`${base}/api/whatsapp/${connectionId}/templates/notice`, 'POST'));

  return (
    <div style={box}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Reaching people who have not written to you</div>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary, #4B5563)', margin: '0 0 12px' }}>
        WhatsApp only lets you send a full message to someone who wrote in the last 24 hours. For everyone else we send
        a short notice first. When they reply, the full message follows.
      </p>
      {!hasAccountId ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            aria-label="WhatsApp Business Account ID"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            placeholder="WhatsApp Business Account ID"
            autoComplete="off"
            style={{
              padding: '7px 10px',
              border: '1px solid var(--color-border)',
              borderRadius: 6,
              fontSize: 13,
              minWidth: 260,
            }}
          />
          <button
            style={{ ...button, opacity: busy || !accountId.trim() ? 0.5 : 1 }}
            disabled={busy || !accountId.trim()}
            onClick={saveAccountId}
          >
            {busy ? 'Saving…' : 'Save Account ID'}
          </button>
          <span style={{ fontSize: 12, color: 'var(--color-text-secondary, #6B7280)' }}>
            Find it in Meta&apos;s WhatsApp settings.
          </span>
        </div>
      ) : hasNotice ? (
        <div style={{ fontSize: 13, color: 'var(--color-success)' }}>
          The notice message is set up. Its approval shows in the list below.
        </div>
      ) : (
        <button style={{ ...button, opacity: busy ? 0.5 : 1 }} disabled={busy} onClick={createNotice}>
          {busy ? 'Creating…' : 'Create the notice message'}
        </button>
      )}
      {error && <p style={{ color: 'var(--color-error)', fontSize: 13, margin: '10px 0 0' }}>{error}</p>}
    </div>
  );
}
