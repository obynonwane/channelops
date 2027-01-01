'use client';

import { useState } from 'react';
import { Btn, FieldGrid, ReasonField, Section as SubSection, TextBox } from '@/components/ui';
import { CreditTypeSelect, Field, Result, Section, useChange, whyOff } from './shared';

export function OrgSection({ onDone }: { onDone: () => Promise<void> }) {
  const [orgId, setOrgId] = useState('');
  const [creditType, setCreditType] = useState('sms');
  const [allowance, setAllowance] = useState('');
  const [until, setUntil] = useState('');
  const [gift, setGift] = useState('');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone, () => setReason(''));
  const ready = !busy && Boolean(reason.trim() && orgId.trim());
  const action = (label: string, enabled: boolean, run: () => void) => (
    <Btn disabled={!enabled} title={whyOff({ busy, ready: enabled })} onClick={run}>
      {label}
    </Btn>
  );

  return (
    <Section
      title="One workspace"
      hint="Give one workspace a different monthly allowance for a set time, or a gift of credits for its reserve. Gifts never expire. Copy the workspace ID from the Orgs page."
    >
      <FieldGrid>
        <Field label="Workspace ID">
          <TextBox value={orgId} onChange={(e) => setOrgId(e.target.value)} />
        </Field>
        <CreditTypeSelect value={creditType} onChange={setCreditType} />
      </FieldGrid>
      <div style={{ marginTop: 16 }}>
        <ReasonField value={reason} onChange={setReason} />
      </div>
      <SubSection title="A different monthly allowance" hint="For a set time, for one credit type.">
        <FieldGrid>
          <Field label="Free credits per seat each month">
            <TextBox value={allowance} onChange={(e) => setAllowance(e.target.value)} />
          </Field>
          <Field label="Until">
            <TextBox type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </Field>
        </FieldGrid>
        <div style={{ marginTop: 12 }}>
          {action(
            'Set allowance',
            ready && Boolean(allowance && until),
            () =>
              void send('PUT', `/admin/orgs/${orgId.trim()}/credit-overrides/${creditType}`, {
                allowancePerSeat: Number(allowance),
                expiresAt: new Date(`${until}T23:59:59Z`).toISOString(),
                reason,
              }),
          )}
        </div>
      </SubSection>
      <SubSection title="A gift of credits" hint="Goes into the workspace's reserve and never expires.">
        <FieldGrid>
          <Field label="Gift (credits)">
            <TextBox value={gift} onChange={(e) => setGift(e.target.value)} />
          </Field>
        </FieldGrid>
        <div style={{ marginTop: 12 }}>
          {action(
            'Send gift',
            ready && Boolean(gift),
            () =>
              void send('POST', `/admin/orgs/${orgId.trim()}/credit-gifts`, {
                creditType,
                amount: Number(gift),
                reason,
              }),
          )}
        </div>
      </SubSection>
      <Result message={message} />
    </Section>
  );
}
