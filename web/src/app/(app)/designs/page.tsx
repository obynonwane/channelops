'use client';

import { useCallback, useEffect, useState } from 'react';
import { PageContainer } from '../../../components/PageContainer';
import DesignWorkbench from '../../../components/DesignWorkbench';
import LookGallery, { BLANK_NAME } from '../../../components/LookGallery';
import { emailDesigns, type DesignContent, type EmailDesign } from '../../../lib/email-designs-api';
import { useSpace } from '../../../contexts/SpaceContext';

/** A look keeps its own name; a second one, or a blank design, takes the lowest number no design of the Space uses. */
function freeName(items: EmailDesign[], base: string): string {
  const used = new Set(items.map((d) => d.name));
  const numbered = base === BLANK_NAME;
  if (!numbered && !used.has(base)) return base;
  let n = numbered ? 1 : 2;
  while (used.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

const muted = { color: 'var(--color-text-secondary)' } as const;

function DesignRow({
  design,
  selected,
  onOpen,
  onCopy,
  onRemove,
}: {
  design: EmailDesign;
  selected: boolean;
  onOpen: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const [sure, setSure] = useState(false);
  return (
    <li
      className="rounded-lg border px-3 py-2 flex items-center gap-2"
      style={{
        borderColor: selected ? 'var(--color-accent)' : 'var(--color-border)',
        background: selected ? 'var(--color-surface-subtle)' : 'var(--color-surface)',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 14,
          height: 14,
          borderRadius: 4,
          background: design.content.colors.accent,
          border: '1px solid var(--color-border)',
        }}
      />
      <button type="button" className="flex-1 text-left text-sm font-semibold truncate" onClick={onOpen}>
        {design.name}
      </button>
      <button type="button" className="text-xs underline" style={muted} onClick={onCopy}>
        Copy
      </button>
      {sure ? (
        <button type="button" className="text-xs font-semibold text-red-600" onClick={onRemove}>
          Delete for good?
        </button>
      ) : (
        <button type="button" className="text-xs underline" style={muted} onClick={() => setSure(true)}>
          Delete
        </button>
      )}
    </li>
  );
}

export default function DesignsPage() {
  const { activeSpaceId: spaceId, spacesLoaded } = useSpace();
  const [items, setItems] = useState<EmailDesign[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [problem, setProblem] = useState('');
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    setItems([]);
    setOpenId(null);
    setChoosing(false);
    if (!spacesLoaded) return;
    if (!spaceId) return setState('failed');
    setState('loading');
    let stale = false;
    emailDesigns
      .list(spaceId)
      .then(({ designs }) => {
        if (stale) return;
        setItems(designs);
        setOpenId(designs[0]?.id ?? null);
        setState('ready');
      })
      .catch(() => !stale && setState('failed'));
    return () => {
      stale = true;
    };
  }, [spaceId, spacesLoaded]);

  const run = useCallback(async (job: () => Promise<void>) => {
    setProblem('');
    try {
      await job();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'That did not work. Try again.');
    }
  }, []);

  const add = (design: EmailDesign) => {
    setItems((all) => [design, ...all]);
    setOpenId(design.id);
  };
  const create = (name: string, content: DesignContent) =>
    run(async () => {
      if (!spaceId) return;
      add((await emailDesigns.create({ spaceId, name: freeName(items, name), content })).design);
      setChoosing(false);
    });
  const copy = (id: string) => run(async () => add((await emailDesigns.copy(id)).design));
  const remove = (id: string) =>
    run(async () => {
      await emailDesigns.remove(id);
      const rest = items.filter((d) => d.id !== id);
      setItems(rest);
      if (openId === id) setOpenId(rest[0]?.id ?? null);
    });
  const open = items.find((d) => d.id === openId);
  const [tucked, setTucked] = useState(false);

  return (
    <PageContainer maxWidth={1320}>
      <header className="mb-6">
        <h1 className="text-2xl font-bold">Email designs</h1>
        <p className="text-sm mt-1" style={muted}>
          A design is how your emails look: colours, logo, and a top and bottom. Everyone in this Space can use the
          designs saved here.
        </p>
      </header>
      {state === 'loading' && <p style={muted}>Loading…</p>}
      {state === 'failed' && <p style={muted}>We could not load the designs. Choose a Space and try again.</p>}
      {state === 'ready' && (
        <div
          className={`grid gap-8 ${tucked ? 'lg:grid-cols-[44px_minmax(0,1fr)]' : 'lg:grid-cols-[260px_minmax(0,1fr)]'}`}
        >
          {tucked && (
            <aside>
              <button
                type="button"
                className="btn btn-secondary w-full px-0"
                aria-label="Show your designs"
                title="Show your designs"
                onClick={() => setTucked(false)}
              >
                ▸
              </button>
            </aside>
          )}
          <aside className="space-y-3" hidden={tucked}>
            <button
              type="button"
              className="text-xs underline underline-offset-2"
              style={muted}
              onClick={() => setTucked(true)}
            >
              Hide this list for more room
            </button>
            <button type="button" className="btn btn-primary w-full" onClick={() => setChoosing(true)}>
              New design
            </button>
            {problem && (
              <p className="text-sm text-red-600" role="alert">
                {problem}
              </p>
            )}
            {items.length === 0 && (
              <p className="text-sm" style={muted}>
                No designs yet. Make one and choose it when you write an email.
              </p>
            )}
            <ul className="space-y-2">
              {items.map((d) => (
                <DesignRow
                  key={d.id}
                  design={d}
                  selected={d.id === openId}
                  onOpen={() => {
                    setChoosing(false);
                    setOpenId(d.id);
                  }}
                  onCopy={() => copy(d.id)}
                  onRemove={() => remove(d.id)}
                />
              ))}
            </ul>
          </aside>
          <main>
            {choosing && <LookGallery onPick={create} onCancel={() => setChoosing(false)} />}
            {open && (
              <div hidden={choosing}>
                <DesignWorkbench
                  key={open.id}
                  design={open}
                  onSaved={(next) => setItems((all) => all.map((d) => (d.id === next.id ? next : d)))}
                />
              </div>
            )}
          </main>
        </div>
      )}
    </PageContainer>
  );
}
