'use client';

import { useState } from 'react';
import { Field, Result, Section, button, dollars, input, useChange, type Settings } from './shared';

export function BillingSection({ billing, onDone }: { billing: Settings['billing']; onDone: () => Promise<void> }) {
  const [price, setPrice] = useState(billing.seatPriceCents ? dollars(billing.seatPriceCents) : '');
  const [discount, setDiscount] = useState(String(billing.annualDiscountMonths));
  const [grace, setGrace] = useState(String(billing.paymentGraceDays));
  const [retries, setRetries] = useState(billing.paymentRetryDays.join(', '));
  const [alerts, setAlerts] = useState(billing.alertLevels.join(', '));
  const [enforced, setEnforced] = useState(billing.creditsEnforced);
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);

  const save = () =>
    send('PUT', '/admin/credit-settings/billing', {
      ...(price && { seatPriceCents: Math.round(Number(price) * 100) }),
      annualDiscountMonths: Number(discount),
      paymentGraceDays: Number(grace),
      paymentRetryDays: retries
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => n > 0),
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
    >
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field label="Price per seat per month (US dollars)">
          <input style={input} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Not set" />
        </Field>
        <Field label="Months free on an annual plan">
          <input style={input} value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </Field>
        <Field label="Days to pay after a failed payment">
          <input style={input} value={grace} onChange={(e) => setGrace(e.target.value)} />
        </Field>
        <Field label="Days after a failed payment to try again">
          <input style={input} value={retries} onChange={(e) => setRetries(e.target.value)} />
        </Field>
        <Field label="Usage alerts (% of allowance used)">
          <input style={input} value={alerts} onChange={(e) => setAlerts(e.target.value)} />
        </Field>
        <Field label="Sends spend credits">
          <select style={input} value={String(enforced)} onChange={(e) => setEnforced(e.target.value === 'true')}>
            <option value="false">Off: sends check and spend nothing</option>
            <option value="true">On: every send spends credits</option>
          </select>
        </Field>
        <Field label="Reason (kept in the audit log)">
          <input style={{ ...input, width: 220 }} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button
          style={{ ...button, opacity: busy || !reason.trim() ? 0.5 : 1 }}
          disabled={busy || !reason.trim()}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
      <Result message={message} />
    </Section>
  );
}
