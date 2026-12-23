'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { reminders as remindersApi, type ReminderConfig, type ReminderTarget } from '../../../../lib/api';
import { PLATFORM_COLORS } from '../../../../lib/platform';
import { fmtDatetime, fmtDatetimeZone } from '../../../../lib/fmt';

const STATUS_TARGET: Record<string, { bg: string; text: string }> = {
  pending: { bg: 'var(--color-surface-subtle)', text: 'var(--color-text-secondary)' },
  acknowledged: { bg: 'var(--color-success-light)', text: 'var(--color-success)' },
  opted_out: { bg: 'var(--color-error-light)', text: 'var(--color-error)' },
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function cadenceText(r: ReminderConfig): string {
  const base = `Reminds every ${plural(r.intervalHours, 'hour', 'hours')} · stops after ${plural(r.maxSends, 'reminder', 'reminders')} per person`;
  return r.deadlineAt ? `${base} · Deadline ${fmtDatetimeZone(r.deadlineAt, r.timeZone)}` : base;
}

function ReminderActions({
  status,
  acting,
  id,
  act,
}: {
  status: string;
  acting: boolean;
  id: string;
  act: (fn: () => Promise<unknown>, newStatus: 'active' | 'paused' | 'ended') => Promise<void>;
}) {
  const router = useRouter();
  const outline =
    'text-sm px-4 py-2 rounded-lg text-slate-700 hover:text-slate-900 transition-colors disabled:opacity-40';
  const border = { border: '1px solid var(--surface-border)' };
  return (
    <div className="flex gap-2">
      {status !== 'ended' && (
        <button
          onClick={() => router.push(`/reminders/${id}/edit`)}
          disabled={acting}
          className={outline}
          style={border}
        >
          Edit
        </button>
      )}
      {status === 'active' && (
        <button
          onClick={() => act(() => remindersApi.pause(id), 'paused')}
          disabled={acting}
          className={outline}
          style={border}
        >
          Pause
        </button>
      )}
      {status === 'paused' && (
        <button
          onClick={() => act(() => remindersApi.resume(id), 'active')}
          disabled={acting}
          className="primary-btn text-sm px-4 py-2 rounded-lg text-white disabled:opacity-40"
        >
          Resume
        </button>
      )}
      {status !== 'ended' && (
        <button
          onClick={() => act(() => remindersApi.end(id), 'ended')}
          disabled={acting}
          className="text-sm px-4 py-2 rounded-lg text-red-600 hover:text-red-700 transition-colors disabled:opacity-40"
          style={{ border: '1px solid var(--color-error)' }}
        >
          End
        </button>
      )}
    </div>
  );
}

export default function ReminderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [reminder, setReminder] = useState<ReminderConfig | null>(null);
  const [targets, setTargets] = useState<ReminderTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [actError, setActError] = useState('');

  useEffect(() => {
    if (!id) return;
    remindersApi
      .get(id)
      .then((r) => {
        setReminder(r.reminder);
        setTargets(r.targets);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function act(fn: () => Promise<unknown>, newStatus: ReminderConfig['status']) {
    setActing(true);
    setActError('');
    try {
      await fn();
      setReminder((prev) => (prev ? { ...prev, status: newStatus } : prev));
    } catch {
      setActError('Action failed. Please try again.');
    } finally {
      setActing(false);
    }
  }

  if (loading)
    return (
      <div className="p-8">
        <p className="text-slate-500 text-sm">Loading…</p>
      </div>
    );
  if (!reminder)
    return (
      <div className="p-8">
        <p className="text-slate-600">Not found.</p>
      </div>
    );

  const acked = targets.filter((t) => t.status === 'acknowledged').length;
  const pending = targets.filter((t) => t.status === 'pending').length;

  return (
    <div className="p-4 md:p-8 max-w-3xl">
      <button
        onClick={() => router.push('/reminders')}
        className="text-slate-500 text-sm hover:text-slate-900 transition-colors mb-6 flex items-center gap-1"
      >
        ← Reminders
      </button>

      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4 mb-6 md:mb-8">
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl font-bold mb-1 break-words">{reminder.title}</h1>
          <p className="text-slate-600 text-sm">{cadenceText(reminder)}</p>
        </div>
        <div className="flex flex-col md:items-end gap-2 md:shrink-0">
          {actError && <p style={{ fontSize: 12, color: 'var(--color-error)', margin: 0 }}>{actError}</p>}
          <ReminderActions status={reminder.status} acting={acting} id={id} act={act} />
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-2 md:gap-3 mb-6 md:mb-8">
        {[
          { label: 'Recipients', value: targets.length },
          { label: 'Confirmed', value: acked, color: acked > 0 ? 'var(--color-success)' : undefined },
          { label: 'Waiting', value: pending, color: pending > 0 ? 'var(--color-warning)' : undefined },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl p-3 md:p-4"
            style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
          >
            <p className="text-slate-500 text-xs mb-1">{card.label}</p>
            <p className="text-2xl font-bold" style={{ color: card.color ?? 'inherit' }}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Message */}
      <div
        className="rounded-xl p-4 md:p-5 mb-6"
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
      >
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-3">Message</p>
        <pre
          className="text-sm font-mono whitespace-pre-wrap break-words leading-relaxed"
          style={{ color: 'var(--color-text)' }}
        >
          {reminder.message}
        </pre>
      </div>

      {/* Target list */}
      {targets.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">Recipients</h2>
          <div className="space-y-2">
            {targets.map((t) => {
              const badge = STATUS_TARGET[t.status] ?? STATUS_TARGET['pending']!;
              const color = PLATFORM_COLORS[t.channel.platform] ?? '#6B7280';
              return (
                <div
                  key={t.id}
                  className="rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1"
                  style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
                  <span className="font-medium text-sm flex-1 min-w-[8rem] break-words">{t.channel.name}</span>
                  <span className="text-xs text-slate-500 capitalize">{t.channel.platform}</span>
                  <span className="text-xs text-slate-500">Sent {t.sendCount}×</span>
                  <span className="text-xs text-slate-500">{fmtDatetime(t.lastSentAt)}</span>
                  <span
                    className="text-xs px-2 py-0.5 rounded-full font-medium"
                    style={{ background: badge.bg, color: badge.text }}
                  >
                    {t.status.replace('_', ' ')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
