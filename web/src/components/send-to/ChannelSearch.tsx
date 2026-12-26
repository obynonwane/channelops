'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PickChannel } from '../../lib/api';
import type { ChannelSource, PickQuery } from './sources';
import { SMALL_SPACE } from './sources';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../lib/platform';

const platformName = (id: string) => PLATFORM_LABELS[id] ?? id;

const SEARCH_WAIT_MS = 250;

type Props = {
  source: ChannelSource;
  pickedIds: string[];
  onToggle: (channel: PickChannel) => void;
  onSeen: (channels: PickChannel[]) => void;
  children?: ReactNode;
};

const EMPTY: PickQuery = { q: '', audienceId: '', platform: '' };

type FiltersProps = {
  summary: ChannelSource['summary'];
  draft: string;
  query: PickQuery;
  onDraft: (text: string) => void;
  onQuery: (patch: Partial<PickQuery>) => void;
  onClear: () => void;
};

function Filters({ summary, draft, query, onDraft, onQuery, onClear }: FiltersProps) {
  const filtered = query.q !== '' || query.audienceId !== '' || query.platform !== '';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="search"
        role="searchbox"
        aria-label="Search channels"
        placeholder="Search channels"
        maxLength={100}
        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        style={{ flex: '1 1 220px', background: 'var(--color-surface)' }}
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
      />
      <select
        aria-label="Audience"
        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        value={query.audienceId}
        onChange={(e) => onQuery({ audienceId: e.target.value })}
      >
        <option value="">All audiences</option>
        {summary.audiences.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Platform"
        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        value={query.platform}
        onChange={(e) => onQuery({ platform: e.target.value })}
      >
        <option value="">All platforms</option>
        {summary.platforms.map((p) => (
          <option key={p} value={p}>
            {platformName(p)}
          </option>
        ))}
      </select>
      {filtered && (
        <button type="button" className="text-xs text-slate-600 underline" onClick={onClear}>
          Clear filters
        </button>
      )}
    </div>
  );
}

export default function ChannelSearch({ source, pickedIds, onToggle, onSeen, children }: Props) {
  const { summary } = source;
  const small = summary.total <= SMALL_SPACE;
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState<PickQuery>(EMPTY);
  const [rows, setRows] = useState<PickChannel[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const run = useCallback(
    (q: PickQuery, append: boolean) => {
      const ticket = ++latest.current;
      setLoading(true);
      setFailed(false);
      source
        .load(q)
        .then((page) => {
          if (ticket !== latest.current) return;
          setRows((old) => (append ? [...old, ...page.channels] : page.channels));
          setTotal(page.total);
          setNext(page.nextCursor);
          onSeen(page.channels);
        })
        .catch(() => ticket === latest.current && setFailed(true))
        .finally(() => ticket === latest.current && setLoading(false));
    },
    [source, onSeen],
  );

  useEffect(() => run(query, false), [query, run]);

  useEffect(() => {
    if (draft === query.q) return;
    const timer = setTimeout(() => setQuery((old) => ({ ...old, q: draft })), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [draft, query.q]);

  const clear = () => {
    setDraft('');
    setQuery(EMPTY);
  };

  return (
    <div className="space-y-2">
      {!small && (
        <Filters
          summary={summary}
          draft={draft}
          query={query}
          onDraft={setDraft}
          onQuery={(patch) => setQuery((old) => ({ ...old, ...patch }))}
          onClear={clear}
        />
      )}

      {!small && !loading && total > 0 && (
        <p className="text-xs text-slate-500">{`Showing ${rows.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`}</p>
      )}

      {failed && <p className="text-sm text-slate-600">Could not load channels. Try again.</p>}
      {!failed && !loading && rows.length === 0 && (
        <p className="text-sm text-slate-500">No channels match. Clear the search or the filters.</p>
      )}

      {children}

      <ul style={{ display: 'grid', gap: 6, margin: 0, padding: 0, listStyle: 'none' }}>
        {rows.map((c) => {
          const checked = pickedIds.includes(c.id);
          return (
            <li key={c.id}>
              <label
                className="flex items-center gap-3 text-sm"
                style={{
                  padding: '8px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  border: `1px solid ${checked ? 'var(--color-brand-border)' : 'var(--color-border)'}`,
                  background: checked ? 'var(--color-brand-light)' : 'var(--color-surface)',
                }}
              >
                <input
                  type="checkbox"
                  aria-label={c.name}
                  checked={checked}
                  onChange={() => onToggle(c)}
                  style={{ accentColor: 'var(--color-brand)' }}
                />
                <span
                  data-platform={c.platform}
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    flexShrink: 0,
                    background: PLATFORM_COLORS[c.platform] ?? 'var(--color-text-muted)',
                  }}
                />
                <span style={{ fontWeight: 600 }}>{c.name}</span>
                <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>{platformName(c.platform)}</span>
                <span style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexWrap: 'wrap' }}>
                  {c.audiences.map((a) => (
                    <span
                      key={a.id}
                      style={{
                        fontSize: 11,
                        padding: '1px 8px',
                        borderRadius: 999,
                        background: 'var(--color-surface-subtle)',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      {a.name}
                    </span>
                  ))}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      {next && (
        <button
          type="button"
          disabled={loading}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
          onClick={() => run({ ...query, cursor: next }, true)}
        >
          Show more
        </button>
      )}
    </div>
  );
}
