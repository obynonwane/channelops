'use client';

import { useState } from 'react';
import { CREDIT_TYPE_LABELS, Field, Result, Section, button, input, useChange, type Settings } from './shared';

function AllowanceRow({ type, value, onDone }: { type: string; value: number; onDone: () => Promise<void> }) {
  const [allowance, setAllowance] = useState(String(value));
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'end', marginBottom: 10, flexWrap: 'wrap' }}>
      <div style={{ width: 90, fontSize: 13, fontWeight: 600 }}>{CREDIT_TYPE_LABELS[type] ?? type}</div>
      <Field label="Free credits per seat each month">
        <input style={input} value={allowance} onChange={(e) => setAllowance(e.target.value)} />
      </Field>
      <Field label="Reason (kept in the audit log)">
        <input style={{ ...input, width: 220 }} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <button
        style={{ ...button, opacity: busy || !reason.trim() ? 0.5 : 1 }}
        disabled={busy || !reason.trim()}
        onClick={() =>
          void send('PUT', `/admin/credit-settings/types/${type}`, { allowancePerSeat: Number(allowance), reason })
        }
      >
        Save
      </button>
      <Result message={message} />
    </div>
  );
}

export function CreditTypesSection({ types, onDone }: { types: Settings['creditTypes']; onDone: () => Promise<void> }) {
  return (
    <Section
      title="Free credits each month"
      hint="What every seat gets each month, per credit type. A change applies from the next monthly reset."
    >
      {types.map((t) => (
        <AllowanceRow
          key={`${t.creditType}-${t.allowancePerSeatMonthly}`}
          type={t.creditType}
          value={t.allowancePerSeatMonthly}
          onDone={onDone}
        />
      ))}
    </Section>
  );
}
