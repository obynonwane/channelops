'use client';

import { useState } from 'react';
import { FieldGrid, TextBox, Select } from '@/components/ui';
import { Field, SaveFooter, Section, dollars, useChange, Result, type Settings } from './shared';

export function BillingSection({ billing, onDone }: { billing: Settings['billing']; onDone: () => Promise<void> }) {
  const [price, setPrice] = useState(billing.seatPriceCents ? dollars(billing.seatPriceCents) : '');
  const [discount, setDiscount] = useState(String(billing.annualDiscountMonths));
  const [grace, setGrace] = useState(String(billing.paymentGraceDays));
  const [retries, setRetries] = useState(billing.paymentRetryDays.join(', '));
  const [alerts, setAlerts] = useState(billing.alertLevels.join(', '));
  const [enforced, setEnforced] = useState(billing.creditsEnforced);
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);

  const retryDays = retries.split(',').map((v) => Number(v.trim()));
  const retriesOk = retryDays.every((d, i) => Number.isInteger(d) && d > 0 && (i === 0 || d > retryDays[i - 1]!));

  const save = () =>
    send('PUT', '/admin/credit-settings/billing', {
      ...(price && { seatPriceCents: Math.round(Number(price) * 100) }),
      annualDiscountMonths: Number(discount),
      paymentGraceDays: Number(grace),
      paymentRetryDays: retryDays,
      alertLevels: alerts
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => n > 0),
      ...(enforced !== billing.creditsEnforced && { creditsEnforced: enforced }),
      reason,
    });

  return (
    <Section
      title="Price and billing"
      hint="One price for every workspace. A new price applies to new subscriptions only. Existing subscriptions keep the price they started with."
      footer={
        <SaveFooter reason={reason} setReason={setReason} busy={busy} ready={retriesOk} onSave={() => void save()} />
      }
    >
      <FieldGrid>
        <Field label="Price per seat per month (US dollars)">
          <TextBox value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Not set" />
        </Field>
        <Field label="Months free on an annual plan">
          <TextBox value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </Field>
        <Field label="Days to pay after a failed payment">
          <TextBox value={grace} onChange={(e) => setGrace(e.target.value)} />
        </Field>
        <Field
          label="Days after a failed payment to try again"
          hint={
            retriesOk
              ? 'Whole days that go up, separated by commas, like 1, 3, 7'
              : 'Use whole days that go up, like 1, 3, 7'
          }
        >
          <TextBox value={retries} onChange={(e) => setRetries(e.target.value)} />
        </Field>
        <Field label="Usage alerts (% of allowance used)" hint="Separated by commas, like 80, 100">
          <TextBox value={alerts} onChange={(e) => setAlerts(e.target.value)} />
        </Field>
        <Field label="Sends spend credits">
          <Select value={String(enforced)} onChange={(e) => setEnforced(e.target.value === 'true')}>
            <option value="false">Off: sends check and spend nothing</option>
            <option value="true">On: every send spends credits</option>
          </Select>
        </Field>
      </FieldGrid>
      <Result message={message} />
    </Section>
  );
}
