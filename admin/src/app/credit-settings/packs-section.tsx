'use client';

import { useState } from 'react';
import { CREDIT_TYPE_LABELS, Field, Result, Section, button, dollars, input, useChange, type Settings } from './shared';

const cell = { padding: '6px 8px', fontSize: 13, textAlign: 'left' as const, borderBottom: '1px solid #F0EEEA' };

type Pack = Settings['packs'][number];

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
    >
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 16 }}>
        <Field label="Credit type">
          <select style={input} value={creditType} onChange={(e) => setCreditType(e.target.value)}>
            {Object.entries(CREDIT_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name">
          <input style={input} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Credits">
          <input style={{ ...input, width: 90 }} value={credits} onChange={(e) => setCredits(e.target.value)} />
        </Field>
        <Field label="Price (US dollars)">
          <input style={{ ...input, width: 90 }} value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label="Reason (kept in the audit log)">
          <input style={{ ...input, width: 200 }} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button
          style={{ ...button, opacity: disabled ? 0.5 : 1 }}
          disabled={disabled}
          onClick={() =>
            void send('POST', '/admin/credit-settings/packs', {
              creditType,
              name,
              credits: Number(credits),
              priceCents: Math.round(Number(price) * 100),
              reason,
            })
          }
        >
          Add pack
        </button>
      </div>
      <Result message={message} />
      <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 720 }}>
        <tbody>
          {packs.map((p) => (
            <tr key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
              <td style={cell}>{CREDIT_TYPE_LABELS[p.creditType] ?? p.creditType}</td>
              <td style={cell}>{p.name}</td>
              <td style={cell}>{p.credits} credits</td>
              <td style={cell}>${dollars(p.priceCents)}</td>
              <td style={cell}>
                <button
                  style={{ ...button, background: '#6B7280', opacity: disabled ? 0.5 : 1 }}
                  disabled={disabled}
                  onClick={() => void clearIfSaved(toggle(p))}
                >
                  {p.active ? 'Hide' : 'Show'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
