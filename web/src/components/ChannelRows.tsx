'use client';

import type { ChatCheck } from '../lib/bring-bot-api';
import { MAX_CHANNELS, emptyRow, rowsFromPaste, type ChannelRow } from '../lib/parse-chat-lines';

const muted = { color: 'var(--color-text-secondary)' } as const;

function Result({ result }: { result: ChatCheck }) {
  return (
    <p
      className="text-xs mt-1 flex gap-1.5"
      style={{ color: result.ok ? 'var(--color-text-secondary)' : 'var(--color-error)' }}
    >
      <span aria-hidden>{result.ok ? '✓' : '✕'}</span>
      <span>
        <span className="font-medium">{result.name || result.chatId}</span>
        <span aria-hidden> · </span>
        {result.ok ? 'Ready' : result.reason}
      </span>
    </p>
  );
}

/** The channels to move: a Chat ID box and an optional Name box on each row. Pasting several IDs fills one row each. */
export default function ChannelRows({
  rows,
  results,
  lookups,
  looking,
  onChange,
  onLookup,
}: {
  rows: ChannelRow[];
  results: ChatCheck[] | null;
  lookups: Record<string, ChatCheck>;
  looking: string[];
  onChange: (rows: ChannelRow[], note?: string) => void;
  onLookup: (items: { key: number; chatId: string }[]) => void;
}) {
  const nextKey = () => Math.max(0, ...rows.map((r) => r.key)) + 1;
  const edit = (key: number, patch: Partial<ChannelRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const editChatId = (row: ChannelRow, chatId: string) =>
    edit(row.key, row.auto ? { chatId, name: '', auto: false } : { chatId });

  function paste(key: number, text: string) {
    const pasted = rowsFromPaste(text, nextKey());
    const at = rows.findIndex((r) => r.key === key);
    const merged = [...rows.slice(0, at), ...pasted, ...rows.slice(at + 1)];
    const kept = merged.slice(0, MAX_CHANNELS);
    onChange(kept, merged.length > kept.length ? `Only the first ${MAX_CHANNELS} were kept.` : undefined);
    onLookup(kept.filter((r) => pasted.some((p) => p.key === r.key)));
  }

  return (
    <div className="space-y-3">
      <div className="hidden sm:grid grid-cols-[1fr_1fr_28px] gap-3 text-sm" style={muted}>
        <span>Chat ID</span>
        <span>Name</span>
        <span />
      </div>
      {rows.map((row, i) => {
        const id = row.chatId.trim();
        const result = results?.find((r) => r.chatId === id) ?? lookups[id];
        return (
          <div key={row.key}>
            <div className="grid sm:grid-cols-[1fr_1fr_28px] gap-3 items-start">
              <input
                className="field !mt-0"
                aria-label={`Chat ID ${i + 1}`}
                placeholder="-1001234567890"
                value={row.chatId}
                onChange={(e) => editChatId(row, e.target.value)}
                onBlur={() => onLookup([row])}
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text');
                  if (!text.includes('\n')) return;
                  e.preventDefault();
                  paste(row.key, text);
                }}
              />
              <input
                className="field !mt-0"
                aria-label={`Name ${i + 1}`}
                placeholder={looking.includes(id) ? 'Looking up the name…' : 'Shown in ChannelOps'}
                value={row.name}
                onChange={(e) => edit(row.key, { name: e.target.value, auto: false })}
              />
              {rows.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove channel ${i + 1}`}
                  className="h-[38px] text-lg leading-none"
                  style={muted}
                  onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
                >
                  ×
                </button>
              )}
            </div>
            {result && <Result result={result} />}
          </div>
        );
      })}
      <button
        type="button"
        className="text-sm underline disabled:opacity-50 disabled:no-underline"
        style={muted}
        disabled={rows.length >= MAX_CHANNELS}
        onClick={() => onChange([...rows, emptyRow(nextKey())])}
      >
        Add another channel
      </button>
    </div>
  );
}
