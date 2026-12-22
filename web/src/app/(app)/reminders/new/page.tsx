'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  announcements as announcementsApi,
  reminders as remindersApi,
  spaces as spacesApi,
  type Space,
  type PickChannel,
} from '../../../../lib/api';
import SendToPicker, { type SendTo } from '../../../../components/SendToPicker';

type RecipientPickerProps = {
  announcementId: string;
  channelList: PickChannel[] | null;
  listFailed: boolean;
  spaceId: string;
  value: SendTo;
  onChange: (next: SendTo) => void;
};

function RecipientPicker({ announcementId, channelList, listFailed, spaceId, value, onChange }: RecipientPickerProps) {
  if (announcementId) {
    return (
      channelList && <SendToPicker channels={channelList} value={value} onChange={onChange} allowEveryone={false} />
    );
  }
  return spaceId && <SendToPicker spaceId={spaceId} value={value} onChange={onChange} allowEveryone={false} />;
}

export default function NewReminderPage() {
  const router = useRouter();
  const announcementId = useSearchParams().get('announcementId') ?? '';
  const [spaceList, setSpaceList] = useState<Space[]>([]);
  const [channelList, setChannelList] = useState<PickChannel[] | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [spaceId, setSpaceId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [intervalHours, setIntervalHours] = useState(24);
  const [deadlineAt, setDeadlineAt] = useState('');
  const [maxSends, setMaxSends] = useState(10);
  const [target, setTarget] = useState<SendTo>({ mode: 'channels', audienceIds: [], channelIds: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    spacesApi
      .list()
      .then((r) => {
        setSpaceList(r.spaces);
        const first = r.spaces[0];
        if (first) setSpaceId((current) => current || first.id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!announcementId) return;
    announcementsApi
      .get(announcementId)
      .then((r) => setSpaceId(r.announcement.spaceId))
      .catch(() => {});
  }, [announcementId]);

  useEffect(() => {
    if (!announcementId) return;
    announcementsApi
      .recipients(announcementId)
      .then((r) => setChannelList(r.channels))
      .catch(() => setListFailed(true));
  }, [announcementId]);

  const chosen = target.audienceIds.length + target.channelIds.length;

  async function handleSubmit() {
    if (!title.trim() || !message.trim() || !chosen) return;
    setLoading(true);
    setError('');
    try {
      const { reminder } = await remindersApi.create({
        spaceId,
        title,
        message,
        intervalHours,
        maxSends,
        ...(deadlineAt && { deadlineAt: new Date(deadlineAt).toISOString() }),
        ...(announcementId && { announcementId }),
        ...(target.mode === 'audiences' ? { audienceIds: target.audienceIds } : { channelIds: target.channelIds }),
      });
      router.push(`/reminders/${reminder.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create reminder');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-8 max-w-2xl">
      <button
        onClick={() => router.push('/reminders')}
        className="text-slate-500 text-sm hover:text-slate-900 transition-colors mb-6 flex items-center gap-1"
      >
        ← Reminders
      </button>

      <h1 className="text-2xl font-bold mb-8">New reminder</h1>

      <div className="space-y-6">
        {/* Space */}
        {spaceList.length > 1 && !announcementId && (
          <div>
            <label className="block text-sm font-medium mb-1.5">Space</label>
            <select
              value={spaceId}
              onChange={(e) => {
                setSpaceId(e.target.value);
                setTarget({ mode: 'channels', audienceIds: [], channelIds: [] });
              }}
              className="w-full px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors"
            >
              {spaceList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Title */}
        <div>
          <label className="block text-sm font-medium mb-1.5">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-4 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors"
            placeholder="Action required: confirm receipt"
          />
        </div>

        {/* Message */}
        <div>
          <label className="block text-sm font-medium mb-1.5">
            Message <span className="text-slate-500 font-normal">(Markdown)</span>
          </label>
          <textarea
            rows={6}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-4 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors font-mono text-sm resize-none"
            placeholder="Please confirm you have completed the required action."
          />
        </div>

        {/* Schedule */}
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">Repeat every</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={720}
                value={intervalHours}
                onChange={(e) => setIntervalHours(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors text-sm"
              />
              <span className="text-slate-600 text-sm shrink-0">hours</span>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Max sends</label>
            <input
              type="number"
              min={1}
              max={100}
              value={maxSends}
              onChange={(e) => setMaxSends(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Deadline (optional)</label>
            <input
              type="datetime-local"
              value={deadlineAt}
              onChange={(e) => setDeadlineAt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)] transition-colors text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Send the reminder to</label>
          <RecipientPicker
            announcementId={announcementId}
            channelList={channelList}
            listFailed={listFailed}
            spaceId={spaceId}
            value={target}
            onChange={setTarget}
          />
        </div>

        {error && <p className="text-red-600 text-sm bg-red-50 px-4 py-2 rounded-lg">{error}</p>}

        <button
          onClick={handleSubmit}
          disabled={loading || !title.trim() || !message.trim() || !chosen}
          className="primary-btn px-6 py-3 rounded-lg font-semibold text-white disabled:opacity-50"
        >
          {loading ? 'Creating…' : 'Create reminder'}
        </button>
      </div>
    </div>
  );
}
