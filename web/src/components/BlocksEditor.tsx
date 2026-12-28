'use client';

import { useState, type ReactNode } from 'react';
import {
  ADDABLE,
  BLOCK_NAMES,
  LEAF_TYPES,
  MAX_BLOCKS,
  move,
  newBlock,
  newLeaf,
  replaceAt,
  without,
  type Block,
  type LeafBlock,
} from '../lib/email-blocks';
import { LeafForm, SimpleForm, StyleFields } from './BlockForms';
import { Segmented, muted } from './DesignFields';

type Upload = (file: File) => Promise<string>;
const chip =
  'px-3 py-1.5 rounded-lg text-sm font-semibold border border-[var(--color-border)] bg-[var(--color-surface)] disabled:opacity-50';
const icon =
  'h-7 w-7 inline-flex items-center justify-center rounded-md text-sm border border-[var(--color-border)] bg-[var(--color-surface)] disabled:opacity-30';

function Controls({
  index,
  count,
  title,
  onMove,
  onRemove,
  removeOnly = false,
}: {
  removeOnly?: boolean;
  title: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      {!removeOnly && (
        <>
          <button
            type="button"
            className={icon}
            style={muted}
            aria-label={`Move ${title} up`}
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            ↑
          </button>
          <button
            type="button"
            className={icon}
            style={muted}
            aria-label={`Move ${title} down`}
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
          >
            ↓
          </button>
        </>
      )}
      <button
        type="button"
        className={icon}
        style={{ color: 'var(--color-error)' }}
        aria-label={`Remove ${title}`}
        onClick={onRemove}
      >
        ✕
      </button>
    </div>
  );
}

const clip = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);

function summaryOf(block: Block): string {
  if (block.type === 'text') return clip(block.text.replace(/\s+/g, ' ').trim());
  if (block.type === 'button') return clip(block.label);
  if (block.type === 'image') return clip(block.alt);
  if (block.type === 'table') return `${block.rows[0]?.length ?? 0} columns, ${block.rows.length} rows`;
  if (block.type === 'columns') return `${block.columns.length} columns`;
  return '';
}

function Card({
  title,
  summary,
  startOpen,
  controls,
  children,
}: {
  title: string;
  summary: string;
  startOpen: boolean;
  controls: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="card p-2 space-y-3" aria-label={title}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? 'Close' : 'Open'} ${title}`}
          className="flex flex-1 min-w-0 items-center gap-2 px-2 py-1 text-left"
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden="true" style={muted}>
            {open ? '▾' : '▸'}
          </span>
          <span className="text-sm font-semibold">{title}</span>
          {summary && (
            <span className="text-sm truncate" style={muted}>
              {summary}
            </span>
          )}
        </button>
        {controls}
      </div>
      {open && <div className="px-2 pb-2 space-y-3">{children}</div>}
    </section>
  );
}

function AddRow<T extends string>({
  label,
  types,
  disabled,
  onAdd,
}: {
  label: string;
  types: readonly T[];
  disabled: (t: T) => boolean;
  onAdd: (t: T) => void;
}) {
  return (
    <div className="space-y-2">
      <span className="block text-sm" style={muted}>
        {label}
      </span>
      <div className="flex flex-wrap gap-2">
        {types.map((t) => (
          <button key={t} type="button" className={chip} disabled={disabled(t)} onClick={() => onAdd(t)}>
            {BLOCK_NAMES[t as Block['type']]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Columns({
  block,
  onChange,
  upload,
}: {
  block: Extract<Block, { type: 'columns' }>;
  onChange: (b: Block) => void;
  upload: Upload;
}) {
  const setColumn = (c: number, list: LeafBlock[]) =>
    onChange({ ...block, columns: replaceAt(block.columns, c, list) });
  const count = block.columns.length;
  const [kept, setKept] = useState<LeafBlock[][]>([]);
  const resize = (n: string) => {
    const want = Number(n);
    if (want < count) setKept([...block.columns.slice(want), ...kept]);
    const columns = Array.from({ length: want }, (_, c) => block.columns[c] ?? kept[c - count] ?? [newLeaf('text')]);
    onChange({ ...block, columns });
  };
  return (
    <div className="space-y-3">
      <p className="text-sm" style={muted}>
        Each box sits next to the others in the email. On a phone they stack.
      </p>
      <div className="space-y-1 text-sm">
        <span style={muted}>How many boxes</span>
        <div>
          <Segmented
            label="How many columns"
            value={String(count)}
            options={[
              { value: '2', text: 'Two' },
              { value: '3', text: 'Three' },
            ]}
            onPick={resize}
          />
        </div>
      </div>
      <div className="grid gap-3 items-start" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
        {block.columns.map((list, c) => (
          <div
            key={c}
            className="min-w-0 space-y-3 rounded-lg p-3"
            style={{ background: 'var(--color-surface-subtle)' }}
          >
            <h5 className="text-xs font-bold uppercase tracking-wider" style={muted}>
              Box {c + 1}
            </h5>
            {list.map((leaf, i) => (
              <div
                key={`${i}-${leaf.type}`}
                className="space-y-2"
                role="group"
                aria-label={`${BLOCK_NAMES[leaf.type]} ${i + 1} in box ${c + 1}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-sm font-semibold">{BLOCK_NAMES[leaf.type]}</span>
                  <Controls
                    removeOnly
                    title={`${BLOCK_NAMES[leaf.type]} ${i + 1}`}
                    index={i}
                    count={list.length}
                    onMove={(to) => setColumn(c, move(list, i, to))}
                    onRemove={() => setColumn(c, without(list, i))}
                  />
                </div>
                <LeafForm plain block={leaf} upload={upload} onChange={(b) => setColumn(c, replaceAt(list, i, b))} />
              </div>
            ))}
            <AddRow
              label="Add to this box"
              types={LEAF_TYPES}
              disabled={() => list.length >= 5}
              onAdd={(t) => setColumn(c, [...list, newLeaf(t)])}
            />
          </div>
        ))}
      </div>
      <StyleFields block={block} onChange={onChange} />
    </div>
  );
}

function BlockBody({ block, onChange, upload }: { block: Block; onChange: (b: Block) => void; upload: Upload }) {
  if (block.type === 'columns') return <Columns block={block} onChange={onChange} upload={upload} />;
  return <SimpleForm block={block} onChange={onChange} upload={upload} />;
}

/** The blocks of the email, in the order they are sent: add, change, reorder and remove. */
export default function BlocksEditor({
  blocks,
  onChange,
  upload,
}: {
  blocks: Block[];
  onChange: (b: Block[]) => void;
  upload: Upload;
}) {
  const [fresh, setFresh] = useState(-1);
  const placed = blocks.some((b) => b.type === 'message');
  return (
    <div className="space-y-4">
      {blocks.length === 0 && (
        <p className="text-sm" style={muted}>
          No blocks yet, so the email is just your message. Add a block to put something before or after it.
        </p>
      )}
      {blocks.map((block, i) => (
        <Card
          key={`${i}-${block.type}`}
          title={BLOCK_NAMES[block.type]}
          summary={summaryOf(block)}
          startOpen={i === fresh}
          controls={
            <Controls
              title={`${BLOCK_NAMES[block.type]} ${i + 1}`}
              index={i}
              count={blocks.length}
              onMove={(to) => onChange(move(blocks, i, to))}
              onRemove={() => onChange(without(blocks, i))}
            />
          }
        >
          <BlockBody block={block} upload={upload} onChange={(b) => onChange(replaceAt(blocks, i, b))} />
        </Card>
      ))}
      <AddRow
        label={blocks.length >= MAX_BLOCKS ? 'An email can have up to 50 blocks.' : 'Add a block'}
        types={ADDABLE}
        disabled={(t) => blocks.length >= MAX_BLOCKS || (t === 'message' && placed)}
        onAdd={(t) => {
          setFresh(blocks.length);
          onChange([...blocks, newBlock(t)]);
        }}
      />
    </div>
  );
}
