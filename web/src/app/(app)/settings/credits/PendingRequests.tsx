'use client';

import { useState } from 'react';
import { creditPhrase } from '../../../../lib/billing-format';
import { creditsApi, type CreditRequestRow } from '../../../../lib/credits-api';
import { button, card, isWholeNumber, message, quietButton } from './parts';

function Row({ request, onChanged }: { request: CreditRequestRow; onChanged: () => Promise<void> }) {
  const [amount, setAmount] = useState(String(request.amount));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (approve) await creditsApi.approve(request.id, Number(amount));
      else await creditsApi.decline(request.id);
      await onChanged();
    } catch (err) {
      setError(message(err, 'That could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--color-border)' }}>
      <div style={{ fontSize: 14 }}>
        <strong>{request.requesterName ?? 'Someone'}</strong> asks for {request.amount}{' '}
        {creditPhrase(request.creditType)}
        {request.note ? `: “${request.note}”` : ''}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
        <input
          aria-label="How many to give"
          type="number"
          min={1}
          max={1000000}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          style={{
            width: 100,
            padding: '6px 8px',
            border: '1px solid var(--color-border)',
            borderRadius: 8,
            background: 'var(--color-surface)',
            color: 'var(--color-text)',
          }}
        />
        <button
          type="button"
          style={button}
          disabled={busy || !isWholeNumber(amount)}
          onClick={() => void decide(true)}
        >
          Give
        </button>
        <button type="button" style={quietButton} disabled={busy} onClick={() => void decide(false)}>
          Say no
        </button>
      </div>
      {error && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: 14, margin: '6px 0 0' }}>
          {error}
        </p>
      )}
    </div>
  );
}

export function PendingRequests({
  requests,
  onChanged,
}: {
  requests: CreditRequestRow[];
  onChanged: () => Promise<void>;
}) {
  if (requests.length === 0) return null;
  return (
    <div style={card}>
      <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>People asking for credits</h2>
      {requests.map((r) => (
        <Row key={r.id} request={r} onChanged={onChanged} />
      ))}
    </div>
  );
}
