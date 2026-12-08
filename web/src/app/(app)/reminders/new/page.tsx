'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  reminders as remindersApi,
  channels as channelsApi,
  spaces as spacesApi,
  type Space,
  type Channel,
} from '../../../../lib/api';
import { PLATFORM_COLORS } from '../../../../lib/platform';

export default function NewReminderPage() {
  const router = useRouter();
  const [spaceList, setSpaceList] = useState<Space[]>([]);
  const [channelList, setChannelList] = useState<Channel[]>([]);
  const [spaceId, setSpaceId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [intervalHours, setIntervalHours] = useState(24);
  const [deadlineAt, setDeadlineAt] = useState('');
  const [maxSends, setMaxSends] = useState(10);
  const [selectedChannels, setSelectedChannels] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    spacesApi
      .list()
      .then((r) => {
        setSpaceList(r.spaces);
        if (r.spaces.length > 0 && r.spaces[0]) setSpaceId(r.spaces[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!spaceId) return;
    channelsApi
      .list(spaceId)
      .then((r) => setChannelList(r.channels.filter((c) => c.env === 'live')))
      .catch(() => {});
  }, [spaceId]);

  function toggleChannel(id: string) {
    setSelectedChannels((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit() {
    if (!title.trim() || !message.trim() || selectedChannels.size === 0) return;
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
        channelIds: [...selectedChannels],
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
        {spaceList.length > 1 && (
          <div>
            <label className="block text-sm font-medium mb-1.5">Space</label>
            <select
              value={spaceId}
              onChange={(e) => setSpaceId(e.target.value)}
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

        {/* Channel picker */}
        <div>
          <label className="block text-sm font-medium mb-2">
            Target channels
            {selectedChannels.size > 0 && (
              <span className="ml-2 text-slate-500 font-normal text-xs">{selectedChannels.size} selected</span>
            )}
          </label>
          {channelList.length === 0 ? (
            <p className="text-slate-500 text-sm">No live channels in this space.</p>
          ) : (
            <div
              className="rounded-xl divide-y"
              style={
                {
                  border: '1px solid var(--surface-border)',
                  '--divide-color': 'var(--surface-border)',
                } as React.CSSProperties
              }
            >
              {channelList.map((ch) => (
                <label
                  key={ch.id}
                  className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={selectedChannels.has(ch.id)}
                    onChange={() => toggleChannel(ch.id)}
                    className="rounded"
                  />
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: PLATFORM_COLORS[ch.platform] ?? '#6B7280' }}
                  />
                  <span className="text-sm font-medium flex-1">{ch.name}</span>
                  <span className="text-xs text-slate-500 capitalize">{ch.platform}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {error && <p className="text-red-600 text-sm bg-red-50 px-4 py-2 rounded-lg">{error}</p>}

        <button
          onClick={handleSubmit}
          disabled={loading || !title.trim() || !message.trim() || selectedChannels.size === 0}
          className="primary-btn px-6 py-3 rounded-lg font-semibold text-white disabled:opacity-50"
        >
          {loading ? 'Creating…' : 'Create reminder'}
        </button>
      </div>
    </div>
  );
}
