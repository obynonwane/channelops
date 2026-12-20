'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useSpace } from '../contexts/SpaceContext';
import { canCreateSpace } from '../lib/space-permissions';
import { SpaceTile } from './SpaceTile';

const CARD: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '10px 14px',
  borderRadius: 10,
  fontSize: 14,
  fontWeight: 600,
  color: 'var(--color-text)',
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  textDecoration: 'none',
  scrollSnapAlign: 'start',
};

function useScrollEdges(ref: React.RefObject<HTMLUListElement | null>) {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdges({ left: el.scrollLeft > 0, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [ref]);
  return edges;
}

function moveFocus(list: HTMLUListElement, key: string) {
  const items = Array.from(list.querySelectorAll<HTMLElement>('button, a'));
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = items[at + (key === 'ArrowRight' ? 1 : -1)];
  next?.focus();
}

const ARROW: React.CSSProperties = {
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
  color: 'var(--color-text-secondary)',
  borderRadius: 8,
  width: 32,
  height: 32,
  cursor: 'pointer',
  flexShrink: 0,
};

export function SpaceStrip({ orgRole }: { orgRole: string | null | undefined }) {
  const { activeSpaceId, joinedSpaces, setActiveSpaceId } = useSpace();
  const listRef = useRef<HTMLUListElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const edges = useScrollEdges(listRef);

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [activeSpaceId, joinedSpaces.length]);

  const scroll = (direction: 1 | -1) => listRef.current?.scrollBy({ left: direction * 240, behavior: 'smooth' });
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    moveFocus(e.currentTarget, e.key);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
      <button
        type="button"
        aria-label="Scroll Spaces left"
        className="hidden md:block"
        style={ARROW}
        onClick={() => scroll(-1)}
      >
        ‹
      </button>
      <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <ul
          ref={listRef}
          aria-label="Your Spaces"
          onKeyDown={onKeyDown}
          style={{
            display: 'flex',
            gap: 10,
            margin: 0,
            padding: 2,
            listStyle: 'none',
            overflowX: 'auto',
            scrollSnapType: 'x proximity',
          }}
        >
          {canCreateSpace(orgRole, joinedSpaces) && (
            <li style={{ flexShrink: 0 }}>
              <Link
                href="/spaces?new=1"
                style={{
                  ...CARD,
                  border: '1px dashed var(--color-brand)',
                  color: 'var(--color-brand)',
                  background: 'var(--color-brand-light)',
                }}
              >
                <span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>
                  +
                </span>
                Create a Space
              </Link>
            </li>
          )}
          {joinedSpaces.map((s) => {
            const active = s.id === activeSpaceId;
            return (
              <li key={s.id} style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  ref={active ? activeRef : null}
                  aria-pressed={active}
                  onClick={() => setActiveSpaceId(s.id)}
                  style={{
                    ...CARD,
                    border: active ? '2px solid var(--color-brand)' : CARD.border!,
                    background: active ? 'var(--color-brand-light)' : 'var(--color-surface)',
                  }}
                >
                  <SpaceTile name={s.name} />
                  {s.name}
                </button>
              </li>
            );
          })}
        </ul>
        {edges.left && <Fade side="left" />}
        {edges.right && <Fade side="right" />}
      </div>
      <button
        type="button"
        aria-label="Scroll Spaces right"
        className="hidden md:block"
        style={ARROW}
        onClick={() => scroll(1)}
      >
        ›
      </button>
    </div>
  );
}

function Fade({ side }: { side: 'left' | 'right' }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        [side]: 0,
        width: 24,
        pointerEvents: 'none',
        background: `linear-gradient(to ${side === 'left' ? 'right' : 'left'}, var(--color-bg), transparent)`,
      }}
    />
  );
}
