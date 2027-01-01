'use client';

import { useState } from 'react';
import { announcementCorrections, type DeliveryRow } from '../lib/api';
import {
  correctionPlan,
  METHOD_CHOICES,
  cannotSend,
  tooLongFor,
  type CorrectionMethod,
  type PlanRow,
} from '../lib/correction-plan';
import { CHAR_LIMITS } from '../lib/message-preview';
import { MessageEditor } from './MessageEditor';

const SECTION_LABEL = {
  display: 'block',
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--color-text-muted)',
  marginBottom: 8,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
} as const;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'The correction could not be sent. Please try again.';
}

function PlanList({ plan }: { plan: PlanRow[] }) {
  if (plan.length === 0) {
    return (
      <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 16 }}>
        No channel received this announcement, so there is nothing to correct.
      </p>
    );
  }
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 16px', fontSize: 13 }}>
      {plan.map((row) => (
        <li
          key={row.platform}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '6px 0',
            borderBottom: '1px solid var(--surface-border)',
          }}
        >
          <span>
            {row.name}
            <span style={{ color: 'var(--color-text-muted)' }}>
              {' '}
              · {row.channels} {row.channels === 1 ? 'channel' : 'channels'}
            </span>
          </span>
          <span style={{ color: row.label === 'Not sent' ? 'var(--color-text-muted)' : 'var(--color-text)' }}>
            {row.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function CorrectionDialog({
  announcementId,
  original,
  delivery,
  onClose,
  onSent,
}: {
  announcementId: string;
  original: string;
  delivery: DeliveryRow[];
  onClose: () => void;
  onSent: () => void;
}) {
  const [source, setSource] = useState(original);
  const [method, setMethod] = useState<CorrectionMethod>('both');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const plan = correctionPlan(delivery, method);
  const unchanged = source.trim() === original.trim();
  const tooLong = tooLongFor(plan, source.length);
  const blocked = sending || cannotSend(source, original, plan);

  async function send() {
    setSending(true);
    setError('');
    try {
      await announcementCorrections.send(announcementId, { correctedSource: source, correctionType: method });
      onSent();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="correction-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.65)',
      }}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 12,
          padding: 28,
          maxWidth: 720,
          width: '94%',
          maxHeight: '92vh',
          overflowY: 'auto',
        }}
      >
        <h3 id="correction-title" style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
          Send a correction
        </h3>
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 16, lineHeight: 1.6 }}>
          This announcement has already been sent. Change the text below and it is formatted for each platform, as a new
          announcement would be.
        </p>

        <MessageEditor
          rows={5}
          minHeight={130}
          showWarnings={false}
          source={source}
          setSource={setSource}
          platforms={[...new Set(plan.map((p) => p.platform))]}
          label="Corrected message"
        />

        <div style={{ marginTop: 18 }}>
          <span style={SECTION_LABEL}>How to send it</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {METHOD_CHOICES.map((choice) => (
              <label key={choice.value} style={{ display: 'flex', gap: 10, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="radio"
                  name="correctionType"
                  value={choice.value}
                  checked={method === choice.value}
                  onChange={() => setMethod(choice.value)}
                  style={{ marginTop: 2 }}
                />
                <span>{choice.title}</span>
              </label>
            ))}
          </div>
        </div>

        <span style={SECTION_LABEL}>What will happen</span>
        <PlanList plan={plan} />

        {plan.length > 0 && plan.every((row) => row.label === 'Not sent') && (
          <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>
            This method reaches none of the channels. Choose another way to send it.
          </p>
        )}
        {tooLong && (
          <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>
            This is too long for {tooLong.name} (up to {CHAR_LIMITS[tooLong.platform]?.toLocaleString('en-US')}{' '}
            characters). Shorten it, or choose a method that leaves {tooLong.name} out.
          </p>
        )}
        {error && <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>{error}</p>}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              border: '1px solid var(--surface-border)',
              background: 'none',
              color: 'var(--color-text-muted)',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            Cancel
          </button>
          <button
            onClick={send}
            disabled={blocked}
            title={unchanged ? 'Change the text first' : undefined}
            style={{
              padding: '8px 20px',
              borderRadius: 6,
              border: 'none',
              background: 'var(--color-brand)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
              opacity: blocked ? 0.5 : 1,
            }}
          >
            {sending ? 'Sending…' : 'Send correction'}
          </button>
        </div>
      </div>
    </div>
  );
}
