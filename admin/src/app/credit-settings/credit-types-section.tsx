'use client';

import { useState } from 'react';
import { Btn, ReasonField, TextBox } from '@/components/ui';
import { CREDIT_TYPE_LABELS, Result, Section, useChange, whyOff, type Settings } from './shared';

function AllowanceRow(p: {
  type: string;
  value: number;
  reason: string;
  onDone: () => Promise<void>;
  onSaved: () => void;
}) {
  const [allowance, setAllowance] = useState(String(p.value));
  const { send, busy, message } = useChange(p.onDone, p.onSaved);
  const ready = !!p.reason.trim() && allowance !== String(p.value);
  return (
    <div className="ui-row ui-row-wide">
      <div>
        <div className="ui-row-label">{CREDIT_TYPE_LABELS[p.type] ?? p.type}</div>
        <Result message={message} />
      </div>
      <div className="ui-inline">
        <TextBox
          aria-label={`Free credits per seat each month, ${p.type}`}
          value={allowance}
          onChange={(e) => setAllowance(e.target.value)}
        />
        <Btn
          disabled={busy || !ready}
          title={whyOff({ busy, ready })}
          onClick={() =>
            void send('PUT', `/admin/credit-settings/types/${p.type}`, {
              allowancePerSeat: Number(allowance),
              reason: p.reason,
            })
          }
        >
          Save
        </Btn>
      </div>
    </div>
  );
}

export function CreditTypesSection({ types, onDone }: { types: Settings['creditTypes']; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  return (
    <Section
      title="Free credits each month"
      hint="What every seat gets each month, per credit type. A change applies from the next monthly reset."
      footer={
        <ReasonField
          value={reason}
          onChange={setReason}
          width={380}
          label="Reason for the change you save (kept in the audit log)"
        />
      }
    >
      {types.map((t) => (
        <AllowanceRow
          key={`${t.creditType}-${t.allowancePerSeatMonthly}`}
          type={t.creditType}
          value={t.allowancePerSeatMonthly}
          reason={reason}
          onDone={onDone}
          onSaved={() => setReason('')}
        />
      ))}
    </Section>
  );
}
