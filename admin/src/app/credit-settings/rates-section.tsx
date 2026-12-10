'use client';

import { useState } from 'react';
import { CREDIT_TYPE_LABELS, Field, Result, Section, button, input, useChange, type Settings } from './shared';

const cell = { padding: '6px 8px', fontSize: 13, textAlign: 'left' as const, borderBottom: '1px solid #F0EEEA' };

export function RatesSection({ rates, onDone }: { rates: Settings['rates']; onDone: () => Promise<void> }) {
  const [creditType, setCreditType] = useState('sms');
  const [country, setCountry] = useState('XX');
  const [category, setCategory] = useState('default');
  const [credits, setCredits] = useState('1');
  const [reason, setReason] = useState('');
  const { send, busy, message } = useChange(onDone);
  const key = { creditType, country: country.toUpperCase(), category };

  return (
    <Section
      title="Credits per message"
      hint="Country XX and category default are used when a country or category has no row of its own."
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
        <Field label="Country (2 letters)">
          <input style={{ ...input, width: 70 }} value={country} onChange={(e) => setCountry(e.target.value)} />
        </Field>
        <Field label="Category">
          <input style={input} value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <Field label="Credits per message">
          <input style={{ ...input, width: 90 }} value={credits} onChange={(e) => setCredits(e.target.value)} />
        </Field>
        <Field label="Reason (kept in the audit log)">
          <input style={{ ...input, width: 200 }} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button
          style={{ ...button, opacity: busy || !reason.trim() ? 0.5 : 1 }}
          disabled={busy || !reason.trim()}
          onClick={() =>
            void send('PUT', '/admin/credit-settings/rates', { ...key, creditsPerSend: Number(credits), reason })
          }
        >
          Save rate
        </button>
      </div>
      <Result message={message} />
      <div style={{ maxHeight: 360, overflowY: 'auto', maxWidth: 640 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              {['Type', 'Country', 'Category', 'Credits', ''].map((h) => (
                <th key={h} style={{ ...cell, color: '#6B7280', fontWeight: 600 }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => (
              <tr key={`${r.creditType}-${r.country}-${r.category}`}>
                <td style={cell}>{CREDIT_TYPE_LABELS[r.creditType] ?? r.creditType}</td>
                <td style={cell}>{r.country}</td>
                <td style={cell}>{r.category}</td>
                <td style={cell}>{r.creditsPerSend}</td>
                <td style={cell}>
                  <button
                    style={{ ...button, background: '#6B7280', opacity: busy || !reason.trim() ? 0.5 : 1 }}
                    disabled={busy || !reason.trim()}
                    onClick={() =>
                      void send(
                        'DELETE',
                        '/admin/credit-settings/rates',
                        { creditType: r.creditType, country: r.country, category: r.category, reason },
                        'Removed. It is in the audit log.',
                      )
                    }
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
