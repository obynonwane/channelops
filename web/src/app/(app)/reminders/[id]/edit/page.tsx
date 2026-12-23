'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { reminders as remindersApi } from '../../../../../lib/api';
import { ReminderForm, type ExistingReminder } from '../../../../../components/ReminderForm';

export default function EditReminderPage() {
  const { id } = useParams<{ id: string }>();
  const [existing, setExisting] = useState<ExistingReminder | null>(null);
  const [state, setState] = useState<'loading' | 'missing' | 'ended' | 'ready'>('loading');

  useEffect(() => {
    if (!id) return;
    remindersApi
      .get(id)
      .then((r) => {
        setExisting(r);
        setState(r.reminder.status === 'ended' ? 'ended' : 'ready');
      })
      .catch(() => setState('missing'));
  }, [id]);

  if (state === 'loading') return <p className="p-8 text-slate-500 text-sm">Loading…</p>;
  if (state === 'missing' || !existing) return <p className="p-8 text-slate-600">We could not find that reminder.</p>;
  if (state === 'ended') return <p className="p-8 text-slate-600">This reminder has ended and cannot be changed.</p>;
  return <ReminderForm existing={existing} />;
}
