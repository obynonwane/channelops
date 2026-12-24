'use client';

import { PLATFORM_LABELS } from '../lib/platform';
import { useTelegramBots } from '../lib/use-telegram-bots';

export type ChannelFilterValues = {
  q: string;
  audienceId: string;
  platform: string;
  connectionId: string;
  status: string;
};

type Props = {
  draft: string;
  values: ChannelFilterValues;
  audiences: { id: string; name: string }[];
  platforms: string[];
  onDraft: (text: string) => void;
  onChange: (patch: Partial<ChannelFilterValues>) => void;
};

const field = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900';

/** Channels a Telegram bot reaches. Shown only when the organisation has more than one bot. */
function BotFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const bots = useTelegramBots();
  if (bots.length < 2) return null;
  return (
    <select aria-label="Bot" className={field} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All bots</option>
      {bots.map((b) => (
        <option key={b.id} value={b.id}>
          {b.look.displayName || b.name}
        </option>
      ))}
    </select>
  );
}

export default function ChannelFilters({ draft, values, audiences, platforms, onDraft, onChange }: Props) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <input
        type="search"
        aria-label="Search channels"
        placeholder="Search channels"
        maxLength={100}
        className={field}
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
      />
      {audiences.length > 0 && (
        <select
          aria-label="Audience"
          className={field}
          value={values.audienceId}
          onChange={(e) => onChange({ audienceId: e.target.value })}
        >
          <option value="">All audiences</option>
          {audiences.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
      {platforms.length > 1 && (
        <select
          aria-label="Platform"
          className={field}
          value={values.platform}
          onChange={(e) => onChange({ platform: e.target.value, connectionId: '' })}
        >
          <option value="">All platforms</option>
          {platforms.map((p) => (
            <option key={p} value={p}>
              {PLATFORM_LABELS[p] ?? p}
            </option>
          ))}
        </select>
      )}
      {(values.platform === '' || values.platform === 'telegram') && (
        <BotFilter value={values.connectionId} onChange={(connectionId) => onChange({ connectionId })} />
      )}
      <select
        aria-label="Status"
        className={field}
        value={values.status}
        onChange={(e) => onChange({ status: e.target.value })}
      >
        <option value="">All statuses</option>
        <option value="connected">Connected</option>
        <option value="disconnected">Disconnected</option>
      </select>
    </div>
  );
}
