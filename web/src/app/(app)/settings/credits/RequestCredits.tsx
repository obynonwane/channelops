'use client';

import { useState } from 'react';
import { creditLabel, creditPhrase } from '../../../../lib/billing-format';
import { creditsApi, type CreditRequestRow } from '../../../../lib/credits-api';
import { CREDIT_TYPE_ORDER, isWholeNumber, button, card, fieldStyle, message } from './parts';

export function RequestCredits({
  requests,
  canRequest,
  onChanged,
}: {
  requests: CreditRequestRow[];
  canRequest: boolean;
  onChanged: () => Promise<void>;
}) {
  const [type, setType] = useState('sms');
  const [amount, setAmount] = useState('100');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!canRequest) return null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await creditsApi.ask(type, Number(amount), note.trim() || undefined);
      setNote('');
      await onChanged();
    } catch (err) {
      setError(message(err, 'The request could not be sent.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={card}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16 }}>Need more?</h2>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--color-text-secondary)' }}>
        Ask your team&apos;s owner or admins to share some credits with you.
      </p>
      {requests.map((r) => (
        <p key={r.id} style={{ margin: '0 0 8px', fontSize: 14 }}>
          Waiting for an answer: {r.amount} {creditPhrase(r.creditType)}
        </p>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select aria-label="What you need" value={type} onChange={(e) => setType(e.target.value)} style={fieldStyle}>
          {CREDIT_TYPE_ORDER.map((t) => (
            <option key={t} value={t}>
              {creditLabel(t)}
            </option>
          ))}
        </select>
        <input
          aria-label="How many"
          type="number"
          min={1}
          max={1000000}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          style={{ ...fieldStyle, width: 110 }}
        />
        <input
          aria-label="Reason (optional)"
          placeholder="Reason (optional)"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          style={{ ...fieldStyle, flex: 1, minWidth: 180 }}
        />
        <button type="button" style={button} disabled={busy || !isWholeNumber(amount)} onClick={() => void submit()}>
          Ask for credits
        </button>
      </div>
      {error && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: 14, margin: '8px 0 0' }}>
          {error}
        </p>
      )}
    </div>
  );
}
