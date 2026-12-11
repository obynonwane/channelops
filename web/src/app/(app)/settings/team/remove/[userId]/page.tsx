'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { team, type OrgMember } from '../../../../../../lib/api';
import {
  removalApi,
  type RemovalAnswer,
  type RemovalItem,
  type RemovalPreview,
} from '../../../../../../lib/credits-api';
import { fmtDate } from '../../../../../../lib/fmt';
import { button, card, fieldStyle, message, quietButton } from '../../../credits/parts';

type Choice = { action: 'reassign' | 'cancel'; toUserId: string };

const KIND: Record<RemovalItem['kind'], string> = { announcement: 'Scheduled message', reminder: 'Reminder' };

function ItemRow({
  item,
  choice,
  others,
  onChange,
}: {
  item: RemovalItem;
  choice: Choice;
  others: OrgMember[];
  onChange: (c: Choice) => void;
}) {
  return (
    <div style={{ padding: '12px 0', borderTop: '1px solid var(--color-border)' }}>
      <div style={{ fontSize: 14 }}>
        <strong>{item.title}</strong>
        <span style={{ color: 'var(--color-text-secondary)' }}>
          {' '}
          · {KIND[item.kind]}
          {item.sendAt ? `, goes out ${fmtDate(item.sendAt)}` : ''}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <select
          aria-label={`What to do with ${item.title}`}
          value={choice.action}
          onChange={(e) => onChange({ ...choice, action: e.target.value as Choice['action'] })}
          style={fieldStyle}
        >
          <option value="reassign">Give it to someone else</option>
          <option value="cancel">Cancel it</option>
        </select>
        {choice.action === 'reassign' && (
          <select
            aria-label={`Who takes over ${item.title}`}
            value={choice.toUserId}
            onChange={(e) => onChange({ ...choice, toUserId: e.target.value })}
            style={fieldStyle}
          >
            <option value="">Choose a person</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

export default function RemovePersonPage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const [preview, setPreview] = useState<RemovalPreview | null>(null);
  const [others, setOthers] = useState<OrgMember[]>([]);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ takeEffectAt: string | null; immediate: boolean } | null>(null);

  useEffect(() => {
    Promise.all([removalApi.preview(userId), team.members()])
      .then(([p, m]) => {
        setPreview(p);
        setOthers(m.members.filter((x) => x.id !== userId));
        setChoices(Object.fromEntries(p.items.map((i) => [`${i.kind}:${i.id}`, { action: 'reassign', toUserId: '' }])));
      })
      .catch((err) => setError(message(err, 'This person could not be loaded.')));
  }, [userId]);

  const answers: RemovalAnswer[] = (preview?.items ?? []).map((i) => {
    const c = choices[`${i.kind}:${i.id}`] ?? { action: 'reassign', toUserId: '' };
    return { kind: i.kind, id: i.id, action: c.action, ...(c.action === 'reassign' ? { toUserId: c.toUserId } : {}) };
  });
  const complete = answers.every((a) => a.action === 'cancel' || (a.toUserId ?? '') !== '');

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      setDone(await removalApi.remove(userId, answers));
    } catch (err) {
      setError(message(err, 'The seat could not be removed.'));
    } finally {
      setBusy(false);
    }
  }

  async function keep() {
    setBusy(true);
    try {
      await removalApi.undo(userId);
      router.push('/settings/team');
    } catch (err) {
      setError(message(err, 'The removal could not be taken back.'));
      setBusy(false);
    }
  }

  if (done && preview) {
    const closedNow = done.immediate || !done.takeEffectAt;
    return (
      <div style={{ maxWidth: 680 }}>
        {error && (
          <div role="alert" style={{ ...card, borderColor: 'var(--color-error)' }}>
            {error}
          </div>
        )}
        <div style={card} role="status">
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>
            {closedNow ? `${preview.person.name} has been removed` : `${preview.person.name} will be removed`}
          </h1>
          <p style={{ margin: '0 0 14px', fontSize: 14 }}>
            {closedNow || !done.takeEffectAt
              ? 'Their seat is closed.'
              : `They keep their seat until ${fmtDate(done.takeEffectAt)}, the end of the period you have paid for.`}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={button} onClick={() => router.push('/settings/team')}>
              Back to team
            </button>
            {!closedNow && (
              <button type="button" style={quietButton} disabled={busy} onClick={() => void keep()}>
                Keep {preview.person.name} after all
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 680 }}>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>
        {preview ? `Remove ${preview.person.name}` : 'Remove a person'}
      </h1>
      {preview && (
        <p style={{ margin: '0 0 20px', color: 'var(--color-text-secondary)' }}>
          {preview.takeEffectAt
            ? `They keep their seat until ${fmtDate(preview.takeEffectAt)}, then it closes and you stop paying for it.`
            : 'Their seat closes and you stop paying for it.'}
        </p>
      )}
      {error && (
        <div role="alert" style={{ ...card, borderColor: 'var(--color-error)' }}>
          {error}
        </div>
      )}
      {preview && preview.items.length > 0 && (
        <div style={card}>
          <h2 style={{ margin: '0 0 4px', fontSize: 16 }}>What happens to their work</h2>
          <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--color-text-secondary)' }}>
            These are paid for by {preview.person.name}. Decide what happens to each one.
          </p>
          {preview.items.map((item) => {
            const key = `${item.kind}:${item.id}`;
            return (
              <ItemRow
                key={key}
                item={item}
                choice={choices[key] ?? { action: 'reassign', toUserId: '' }}
                others={others}
                onChange={(c) => setChoices({ ...choices, [key]: c })}
              />
            );
          })}
        </div>
      )}
      {preview && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={button} disabled={busy || !complete} onClick={() => void confirm()}>
            Remove {preview.person.name}
          </button>
          <button type="button" style={quietButton} onClick={() => router.push('/settings/team')}>
            Keep them
          </button>
        </div>
      )}
    </div>
  );
}
