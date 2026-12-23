'use client';

import { useState } from 'react';
import { announcements } from '../lib/api';

type Suggestion = { type: string; field: string; message: string };
type SendTime = { recommendedLabel: string; confidence: string; note: string };
type Result = { suggestions: Suggestion[]; sendTime: SendTime | null; notice: string };

const box = {
  background: 'var(--color-surface-subtle)',
  border: '1px solid var(--color-border)',
  borderRadius: 10,
  padding: '14px 18px',
  marginBottom: 24,
};

function ResultList({ result }: { result: Result }) {
  const { suggestions, sendTime, notice } = result;
  const clean = !notice && suggestions.length === 0 && !sendTime;
  return (
    <>
      {notice && <p style={{ fontSize: 13, color: 'var(--color-error)', margin: '0 0 6px' }}>{notice}</p>}
      {clean && <p style={{ fontSize: 13, color: 'var(--color-success)', margin: 0 }}>✓ Looks good, no suggestions.</p>}
      {suggestions.map((s, i) => (
        <p key={i} style={{ fontSize: 13, color: 'var(--color-text)', margin: '0 0 6px' }}>
          <strong>{s.type === 'warning' ? '⚠' : 'ℹ'}</strong> {s.message}
        </p>
      ))}
      {sendTime && (
        <p style={{ fontSize: 13, color: 'var(--color-text)', margin: 0 }}>
          <strong>Best send time:</strong> {sendTime.recommendedLabel}
          {sendTime.confidence === 'none' ? '.' : ` (${sendTime.confidence} confidence).`} {sendTime.note}
        </p>
      )}
    </>
  );
}

const reason = (err: unknown) => (err instanceof Error ? err.message : 'We could not check the message.');

type Settled<T> = PromiseSettledResult<T>;

function reviewNotice(review: Settled<{ checked?: boolean }>): string {
  if (review.status === 'rejected') return reason(review.reason);
  return review.value.checked === false ? 'We could not check the message right now. Your message is unchanged.' : '';
}

function sendTimeOf(time: Settled<{ recommendedLabel?: string; confidence?: string; note?: string }>): SendTime | null {
  if (time.status !== 'fulfilled' || !time.value.recommendedLabel) return null;
  const { recommendedLabel, confidence, note } = time.value;
  return { recommendedLabel, confidence: confidence ?? 'low', note: note ?? '' };
}

export function CheckMessagePanel({ announcementId }: { announcementId: string }) {
  const [state, setState] = useState<{ busy: boolean; result: Result | null }>({ busy: false, result: null });

  async function check() {
    setState({ busy: true, result: null });
    const [review, time] = await Promise.allSettled([
      announcements.checkMessage(announcementId),
      announcements.suggestedSendTime(announcementId),
    ]);
    const suggestions = review.status === 'fulfilled' ? (review.value.suggestions ?? []) : [];
    setState({ busy: false, result: { suggestions, sendTime: sendTimeOf(time), notice: reviewNotice(review) } });
  }

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Want a second opinion? Uses AI to suggest changes, and shows the best time to send. Nothing changes unless you
          change it.
        </span>
        <button
          onClick={() => void check()}
          disabled={state.busy}
          className="btn btn-secondary"
          style={{ fontSize: 13 }}
        >
          {state.busy ? 'Checking…' : 'Check my message'}
        </button>
      </div>
      {state.result && (
        <div style={{ marginTop: 12 }}>
          <ResultList result={state.result} />
        </div>
      )}
    </div>
  );
}
