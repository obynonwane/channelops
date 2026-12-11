'use client';

import { useState } from 'react';
import { creditLabel } from '../../../../lib/billing-format';
import { creditsApi, type TeamCredits, type TeamMemberCredits } from '../../../../lib/credits-api';
import { CREDIT_TYPE_ORDER, isWholeNumber, button, card, fieldStyle, message } from './parts';

const left = (m: TeamMemberCredits, type: string): number => {
  const w = m.wallets.find((x) => x.type === type);
  return w ? w.allowance + w.topup : 0;
};

function GiveCredits({ person, onChanged }: { person: TeamMemberCredits; onChanged: () => Promise<void> }) {
  const [type, setType] = useState('sms');
  const [amount, setAmount] = useState('50');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function give() {
    setBusy(true);
    setError(null);
    try {
      await creditsApi.moveToPerson(person.id, type, Number(amount));
      await onChanged();
    } catch (err) {
      setError(message(err, 'The credits could not be moved.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select aria-label="Which credits" value={type} onChange={(e) => setType(e.target.value)} style={fieldStyle}>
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
          style={{ ...fieldStyle, width: 100 }}
        />
        <button type="button" style={button} disabled={busy || !isWholeNumber(amount)} onClick={() => void give()}>
          Give from shared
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

export function TeamTable({ team, onChanged }: { team: TeamCredits; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div style={card}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16 }}>Your team</h2>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--color-text-secondary)' }}>
        Credits left, and how many each person used in the last {team.windowDays} days.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-text-secondary)' }}>
              <th style={{ padding: '6px 8px 6px 0' }}>Person</th>
              {CREDIT_TYPE_ORDER.map((t) => (
                <th key={t} style={{ padding: 6 }}>
                  {creditLabel(t)}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {team.members.map((m) => (
              <tr key={m.id} style={{ borderTop: '1px solid var(--color-border)', verticalAlign: 'top' }}>
                <td style={{ padding: '8px 8px 8px 0' }}>
                  {m.name}
                  {open === m.id && <GiveCredits person={m} onChanged={onChanged} />}
                </td>
                {CREDIT_TYPE_ORDER.map((t) => (
                  <td key={t} style={{ padding: 8 }}>
                    {left(m, t)}
                    <span style={{ color: 'var(--color-text-secondary)' }}> ({m.spent[t] ?? 0} used)</span>
                  </td>
                ))}
                <td style={{ padding: 8 }}>
                  <button
                    type="button"
                    onClick={() => setOpen(open === m.id ? null : m.id)}
                    style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer' }}
                  >
                    {open === m.id ? 'Close' : 'Give credits'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
