'use client';

import { useState } from 'react';
import { ActionButton, CreditTypeSelect, Field, Result, Section, input, useChange } from './shared';

export function OrgSection({ onDone }: { onDone: () => Promise<void> }) {
  const [orgId, setOrgId] = useState('');
  const [creditType, setCreditType] = useState('sms');
  const [allowance, setAllowance] = useState('');
  const [until, setUntil] = useState('');
  const [gift, setGift] = useState('');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const ready = !busy && Boolean(reason.trim() && orgId.trim());

  return (
    <Section
      title="One workspace"
      hint="Give one workspace a different monthly allowance for a set time, or a gift of credits for its reserve. Gifts never expire. Copy the workspace ID from the Orgs page."
    >
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label="Workspace ID">
          <input style={{ ...input, width: 280 }} value={orgId} onChange={(e) => setOrgId(e.target.value)} />
        </Field>
        <CreditTypeSelect value={creditType} onChange={setCreditType} />
        <Field label="Reason (kept in the audit log)">
          <input style={{ ...input, width: 220 }} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginTop: 12 }}>
        <Field label="Free credits per seat each month">
          <input style={input} value={allowance} onChange={(e) => setAllowance(e.target.value)} />
        </Field>
        <Field label="Until">
          <input style={input} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        <ActionButton
          label="Set allowance"
          enabled={ready && Boolean(allowance && until)}
          onClick={() =>
            void send('PUT', `/admin/orgs/${orgId.trim()}/credit-overrides/${creditType}`, {
              allowancePerSeat: Number(allowance),
              expiresAt: new Date(`${until}T23:59:59Z`).toISOString(),
              reason,
            })
          }
        />
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginTop: 12 }}>
        <Field label="Gift (credits)">
          <input style={input} value={gift} onChange={(e) => setGift(e.target.value)} />
        </Field>
        <ActionButton
          label="Send gift"
          enabled={ready && Boolean(gift)}
          onClick={() =>
            void send('POST', `/admin/orgs/${orgId.trim()}/credit-gifts`, { creditType, amount: Number(gift), reason })
          }
        />
      </div>
      <Result message={message} />
    </Section>
  );
}
