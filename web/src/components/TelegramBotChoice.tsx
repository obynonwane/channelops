'use client';

import { useTelegramBots } from '@/lib/use-telegram-bots';

/** Lets the person pick which of their Telegram bots a group is added through. Shown only when there is a choice. */
export default function TelegramBotChoice({
  value,
  onChange,
}: {
  value: string;
  onChange: (connectionId: string) => void;
}) {
  const bots = useTelegramBots().filter((b) => b.status === 'active');
  if (bots.length < 2) return null;
  return (
    <label className="block text-sm mb-3">
      <span className="text-slate-600">Add the group through</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-lg px-3 py-2 bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)]"
      >
        <option value="">Our usual bot</option>
        {bots.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}
