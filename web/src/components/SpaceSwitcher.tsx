'use client';

import { useState } from 'react';
import Link from 'next/link';
import { spaces as spacesApi, type Space } from '../lib/api';
import { useSpace } from '../contexts/SpaceContext';
import { canCreateSpace } from '../lib/space-permissions';
import { SpaceTile } from './SpaceTile';
import { matchesSpace, recentFirst } from '../lib/recent-spaces';

const SEARCH_FROM = 6;

const ITEM: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: '7px 8px',
  borderRadius: 6,
  fontSize: 13,
  color: 'rgba(255,255,255,0.85)',
  background: 'transparent',
  border: 'none',
  textAlign: 'left',
  textDecoration: 'none',
  cursor: 'pointer',
};

function LeaveSpace({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const { refresh } = useSpace();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    setError('');
    try {
      await spacesApi.leave(id);
      await refresh();
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave this Space.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: '6px 8px', fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>
      <p style={{ margin: '0 0 6px' }}>Leave {name}?</p>
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          style={{ ...ITEM, width: 'auto', border: '1px solid rgba(255,255,255,0.3)' }}
          onClick={leave}
          disabled={busy}
        >
          Yes, leave
        </button>
        <button type="button" style={{ ...ITEM, width: 'auto' }} onClick={onDone} disabled={busy}>
          Keep it
        </button>
      </div>
      {error && (
        <p role="alert" style={{ margin: '6px 0 0', color: 'var(--color-error-light)' }}>
          {error}
        </p>
      )}
    </div>
  );
}

function SpaceMenuList({
  spaces,
  query,
  activeId,
  onPick,
}: {
  spaces: Space[];
  query: string;
  activeId: string | undefined;
  onPick: (id: string) => void;
}) {
  const visible = recentFirst(spaces).filter((s) => matchesSpace(s, query));
  return (
    <div style={{ maxHeight: 260, overflowY: 'auto' }}>
      {visible.length === 0 && (
        <p style={{ margin: 0, padding: '6px 8px', fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>No Space matches.</p>
      )}
      {visible.map((s) => (
        <button
          key={s.id}
          type="button"
          role="menuitem"
          aria-current={s.id === activeId ? 'true' : undefined}
          style={{ ...ITEM, fontWeight: s.id === activeId ? 700 : 400 }}
          onClick={() => onPick(s.id)}
        >
          <SpaceTile name={s.name} size={20} />
          {s.name}
        </button>
      ))}
    </div>
  );
}

export function SpaceSwitcher({
  orgRole,
  onNavigate,
}: {
  orgRole: string | null | undefined;
  onNavigate?: () => void;
}) {
  const { activeSpace, joinedSpaces, setActiveSpaceId } = useSpace();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [query, setQuery] = useState('');
  const close = () => {
    setQuery('');
    setOpen(false);
    setLeaving(false);
    onNavigate?.();
  };
  const label = activeSpace?.name ?? 'Choose a Space';

  return (
    <div
      style={{ position: 'relative', padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
      onKeyDown={(e) => e.key === 'Escape' && close()}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        style={{
          ...ITEM,
          background: 'rgba(255,255,255,0.08)',
          border: '1px solid rgba(255,255,255,0.15)',
          fontWeight: 600,
        }}
      >
        <SpaceTile name={label} size={22} />
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            top: '100%',
            zIndex: 30,
            padding: 6,
            borderRadius: 8,
            background: '#1a1a1a',
            border: '1px solid rgba(255,255,255,0.15)',
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          {joinedSpaces.length > SEARCH_FROM && (
            <input
              type="search"
              aria-label="Search Spaces"
              placeholder="Search Spaces"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '6px 8px',
                marginBottom: 4,
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                fontSize: 13,
                boxSizing: 'border-box',
              }}
            />
          )}
          <SpaceMenuList
            spaces={joinedSpaces}
            query={query}
            activeId={activeSpace?.id}
            onPick={(id) => {
              setActiveSpaceId(id);
              close();
            }}
          />
          <hr style={{ border: 0, borderTop: '1px solid rgba(255,255,255,0.1)', margin: '6px 0' }} />
          <Link href="/spaces" style={ITEM} onClick={close}>
            All Spaces
          </Link>
          {canCreateSpace(orgRole, joinedSpaces) && (
            <Link href="/spaces?new=1" style={ITEM} onClick={close}>
              Create a Space
            </Link>
          )}
          {activeSpace &&
            joinedSpaces.length > 1 &&
            (leaving ? (
              <LeaveSpace id={activeSpace.id} name={activeSpace.name} onDone={close} />
            ) : (
              <button type="button" style={ITEM} onClick={() => setLeaving(true)}>
                Leave this Space
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
