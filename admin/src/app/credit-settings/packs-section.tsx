'use client';

import { useState } from 'react';
import { Btn, EmptyState, FieldGrid, Pill, Section as SubSection, Table, TextBox } from '@/components/ui';
import {
  CREDIT_TYPE_LABELS,
  CreditTypeSelect,
  Field,
  Result,
  SaveFooter,
  Section,
  dollars,
  useChange,
  whyOff,
  type Settings,
} from './shared';

type Pack = Settings['packs'][number];

function PackRow(p: { pack: Pack; disabled: boolean; reason: string; toggle: (p: Pack) => void }) {
  const { pack } = p;
  return (
    <tr className="ui-tr">
      <td>{CREDIT_TYPE_LABELS[pack.creditType] ?? pack.creditType}</td>
      <td>{pack.name}</td>
      <td className="ui-num">{pack.credits} credits</td>
      <td className="ui-num">${dollars(pack.priceCents)}</td>
      <td>{pack.active ? <Pill tone="good">On sale</Pill> : <Pill tone="idle">Hidden</Pill>}</td>
      <td style={{ textAlign: 'right' }}>
        <Btn
          variant="secondary"
          small
          disabled={p.disabled}
          title={whyOff({ ready: !!p.reason.trim() })}
          onClick={() => p.toggle(pack)}
        >
          {pack.active ? 'Hide' : 'Show'}
        </Btn>
      </td>
    </tr>
  );
}

export function PacksSection({ packs, onDone }: { packs: Pack[]; onDone: () => Promise<void> }) {
  const [creditType, setCreditType] = useState('sms');
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('');
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const disabled = busy || !reason.trim();

  const clearIfSaved = async (saved: Promise<boolean>) => {
    if (await saved) setReason('');
  };

  const toggle = (p: Pack) =>
    send('PUT', `/admin/credit-settings/packs/${p.id}`, {
      creditType: p.creditType,
      name: p.name,
      credits: p.credits,
      priceCents: p.priceCents,
      active: !p.active,
      reason,
    });

  return (
    <Section
      title="Credit packs"
      hint="Packs that workspaces can buy. Hide a pack to stop selling it. Past purchases are not touched."
      footer={
        <SaveFooter
          reason={reason}
          setReason={setReason}
          busy={busy}
          label="Add pack"
          onSave={() =>
            void send('POST', '/admin/credit-settings/packs', {
              creditType,
              name,
              credits: Number(credits),
              priceCents: Math.round(Number(price) * 100),
              reason,
            })
          }
        />
      }
    >
      <FieldGrid>
        <CreditTypeSelect value={creditType} onChange={setCreditType} />
        <Field label="Name">
          <TextBox value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Credits">
          <TextBox value={credits} onChange={(e) => setCredits(e.target.value)} />
        </Field>
        <Field label="Price (US dollars)">
          <TextBox value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </FieldGrid>
      <Result message={message} />
      <SubSection title="Packs" hint="Hiding or showing a pack needs the reason below.">
        {packs.length === 0 ? (
          <EmptyState title="No pack yet">Add one above and workspaces can buy it.</EmptyState>
        ) : (
          <Table headers={['Type', 'Name', 'Credits', 'Price', 'Status', '']}>
            {packs.map((p) => (
              <PackRow
                key={p.id}
                pack={p}
                disabled={disabled}
                reason={reason}
                toggle={(x) => void clearIfSaved(toggle(x))}
              />
            ))}
          </Table>
        )}
      </SubSection>
    </Section>
  );
}
