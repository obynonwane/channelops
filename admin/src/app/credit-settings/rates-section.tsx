'use client';

import { useState } from 'react';
import { Btn, EmptyState, FieldGrid, Section as SubSection, Table, TextBox } from '@/components/ui';
import {
  CREDIT_TYPE_LABELS,
  CreditTypeSelect,
  Field,
  Result,
  SaveFooter,
  Section,
  useChange,
  whyOff,
  type Settings,
} from './shared';

type Rate = Settings['rates'][number];

function RateRow(p: { rate: Rate; reason: string; busy: boolean; remove: (r: Rate) => void }) {
  const { rate: r } = p;
  const ready = !!p.reason.trim();
  return (
    <tr className="ui-tr">
      <td>{CREDIT_TYPE_LABELS[r.creditType] ?? r.creditType}</td>
      <td>{r.country}</td>
      <td>{r.category}</td>
      <td className="ui-num">{r.creditsPerSend}</td>
      <td style={{ textAlign: 'right' }}>
        <Btn
          variant="secondary"
          small
          disabled={p.busy || !ready}
          title={whyOff({ busy: p.busy, ready })}
          onClick={() => p.remove(r)}
        >
          Remove
        </Btn>
      </td>
    </tr>
  );
}

export function RatesSection({ rates, onDone }: { rates: Settings['rates']; onDone: () => Promise<void> }) {
  const [creditType, setCreditType] = useState('sms');
  const [country, setCountry] = useState('XX');
  const [category, setCategory] = useState('default');
  const [credits, setCredits] = useState('1');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone, () => setReason(''));
  const key = { creditType, country: country.toUpperCase(), category };
  const remove = (r: Rate) =>
    void send(
      'DELETE',
      '/admin/credit-settings/rates',
      { creditType: r.creditType, country: r.country, category: r.category, reason },
      'Removed. It is in the audit log.',
    );

  return (
    <Section
      title="Credits per message"
      hint="Country XX and category default are used when a country or category has no row of its own."
      footer={
        <SaveFooter
          reason={reason}
          setReason={setReason}
          busy={busy}
          label="Save rate"
          onSave={() =>
            void send('PUT', '/admin/credit-settings/rates', { ...key, creditsPerSend: Number(credits), reason })
          }
        />
      }
    >
      <FieldGrid>
        <CreditTypeSelect value={creditType} onChange={setCreditType} />
        <Field label="Country (2 letters)">
          <TextBox value={country} onChange={(e) => setCountry(e.target.value)} />
        </Field>
        <Field label="Category">
          <TextBox value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <Field label="Credits per message">
          <TextBox value={credits} onChange={(e) => setCredits(e.target.value)} />
        </Field>
      </FieldGrid>
      <Result message={message} />
      <SubSection title="Rates in use" hint="Removing a rate needs the reason below.">
        {rates.length === 0 ? (
          <EmptyState title="No rate is set yet">Every message uses the default until you save one.</EmptyState>
        ) : (
          <div className="ui-scroll">
            <Table headers={['Type', 'Country', 'Category', 'Credits', '']}>
              {rates.map((r) => (
                <RateRow
                  key={`${r.creditType}-${r.country}-${r.category}`}
                  rate={r}
                  reason={reason}
                  busy={busy}
                  remove={remove}
                />
              ))}
            </Table>
          </div>
        )}
      </SubSection>
    </Section>
  );
}
