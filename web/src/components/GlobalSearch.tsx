'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { search } from '../lib/api';

type SearchResults = {
  announcements: { id: string; title: string; status: string; createdAt: string }[];
  partners: { id: string; name: string }[];
  channels: { id: string; name: string; platform: string }[];
  conversations: { id: string; subject: string; status: string; classification: string | null }[];
};

type ResultItem = {
  type: 'announcement' | 'partner' | 'channel' | 'conversation';
  id: string;
  label: string;
  sub: string;
  href: string;
};

function flattenResults(r: SearchResults): ResultItem[] {
  return [
    ...r.announcements.map((a) => ({
      type: 'announcement' as const,
      id: a.id,
      label: a.title,
      sub: `Announcement · ${a.status}`,
      href: `/announcements/${a.id}`,
    })),
    ...r.partners.map((p) => ({
      type: 'partner' as const,
      id: p.id,
      label: p.name,
      sub: 'Partner',
      href: `/partners/${p.id}`,
    })),
    ...r.channels.map((ch) => ({
      type: 'channel' as const,
      id: ch.id,
      label: ch.name,
      sub: `Channel · ${ch.platform}`,
      href: '/channels',
    })),
    ...r.conversations.map((m) => ({
      type: 'conversation' as const,
      id: m.id,
      label: m.subject,
      sub: `Conversation · ${m.status}`,
      href: `/conversations/${m.id}`,
    })),
  ];
}

const TYPE_ICONS: Record<string, string> = {
  announcement: '📣',
  partner: '🏢',
  channel: '🔗',
  conversation: '💬',
};

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();

  const doSearch = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const r = await search.query(q);
      setResults(flattenResults(r));
      setActiveIdx(0);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const q = e.target.value;
    setQuery(q);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void doSearch(q);
    }, 250);
  }

  function close() {
    setOpen(false);
    setQuery('');
    setResults([]);
    setActiveIdx(0);
  }

  function navigate(item: ResultItem) {
    router.push(item.href);
    close();
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (!open) return;
      if (e.key === 'Escape') {
        close();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(i + 1, results.length - 1));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(i - 1, 0));
      }
      if (e.key === 'Enter' && results[activeIdx]) {
        navigate(results[activeIdx]!);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, results, activeIdx]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, backdropFilter: 'blur(2px)' }}
        onClick={close}
      />
      {/* Palette */}
      <div
        style={{
          position: 'fixed',
          top: '15vh',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 580,
          maxWidth: 'calc(100vw - 2rem)',
          background: '#fff',
          borderRadius: 12,
          zIndex: 201,
          boxShadow: '0 25px 80px rgba(0,0,0,0.3)',
          overflow: 'hidden',
        }}
      >
        {/* Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid #E5E3DF',
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="#9CA3AF"
            strokeWidth="1.7"
            style={{ flexShrink: 0 }}
          >
            <circle cx="6.5" cy="6.5" r="4.5" />
            <path d="M10.5 10.5L14 14" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={handleChange}
            placeholder="Search announcements, partners, channels…"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              fontSize: 15,
              color: '#0F0E0C',
              background: 'transparent',
            }}
          />
          {loading && (
            <div
              style={{
                width: 14,
                height: 14,
                border: '2px solid #E5E3DF',
                borderTopColor: 'var(--color-brand)',
                borderRadius: '50%',
                animation: 'spin 0.6s linear infinite',
                flexShrink: 0,
              }}
            />
          )}
          <kbd
            style={{
              fontSize: 11,
              color: '#9CA3AF',
              background: '#F7F6F3',
              border: '1px solid #E5E3DF',
              borderRadius: 4,
              padding: '1px 5px',
              flexShrink: 0,
            }}
          >
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div style={{ maxHeight: 400, overflowY: 'auto' }}>
          {query.length >= 2 && results.length === 0 && !loading && (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#9CA3AF', fontSize: 14 }}>
              No results for "{query}"
            </div>
          )}
          {query.length < 2 && (
            <div style={{ padding: '1rem 1.5rem', color: '#9CA3AF', fontSize: 13 }}>
              Start typing to search across announcements, partners, channels, and conversations.
            </div>
          )}
          {results.map((item, i) => (
            <div
              key={item.type + item.id}
              onClick={() => navigate(item)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 16px',
                cursor: 'pointer',
                background: i === activeIdx ? '#FFF5F0' : 'transparent',
                borderLeft: i === activeIdx ? '2px solid var(--color-brand)' : '2px solid transparent',
                transition: 'background 100ms',
              }}
              onMouseEnter={() => setActiveIdx(i)}
            >
              <span style={{ fontSize: 16, flexShrink: 0 }}>{TYPE_ICONS[item.type]}</span>
              <div style={{ minWidth: 0 }}>
                <p
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    color: '#0F0E0C',
                    margin: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.label}
                </p>
                <p style={{ fontSize: 12, color: '#9CA3AF', margin: 0, textTransform: 'capitalize' }}>{item.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Footer hint */}
        <div
          style={{
            padding: '8px 16px',
            borderTop: '1px solid #F0EEE9',
            display: 'flex',
            gap: 16,
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: 11, color: '#9CA3AF' }}>↑↓ navigate</span>
          <span style={{ fontSize: 11, color: '#9CA3AF' }}>↵ open</span>
          <span style={{ fontSize: 11, color: '#9CA3AF' }}>ESC close</span>
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </>
  );
}
