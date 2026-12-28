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
const small = 'whitespace-nowrap text-xs underline underline-offset-2 disabled:opacity-40 disabled:no-underline';

function Controls({
  index,
  count,
  title,
  onMove,
  onRemove,
}: {
  title: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      <button
        type="button"
        className={small}
        style={muted}
        aria-label={`Move ${title} up`}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      >
        Move up
      </button>
      <button
        type="button"
        className={small}
        style={muted}
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      >
        Move down
      </button>
      <button
        type="button"
        className={small}
        style={{ color: 'var(--color-error)' }}
        aria-label={`Remove ${title}`}
        onClick={onRemove}
      >
        Remove
      </button>
    </div>
  );
}

function Card({ title, controls, children }: { title: string; controls: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 space-y-3" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className="text-sm font-semibold">{title}</h4>
        {controls}
      </div>
      {children}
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
      <div className="space-y-1 text-sm">
        <span style={muted}>How many columns</span>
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
      <div className="grid gap-3 md:grid-cols-2">
        {block.columns.map((list, c) => (
          <div key={c} className="space-y-3 rounded-lg border border-[var(--color-border)] p-3">
            <h5 className="text-xs font-bold uppercase tracking-wider" style={muted}>
              Column {c + 1}
            </h5>
            {list.map((leaf, i) => (
              <Card
                key={`${i}-${leaf.type}`}
                title={BLOCK_NAMES[leaf.type]}
                controls={
                  <Controls
                    title={`${BLOCK_NAMES[leaf.type]} ${i + 1}`}
                    index={i}
                    count={list.length}
                    onMove={(to) => setColumn(c, move(list, i, to))}
                    onRemove={() => setColumn(c, without(list, i))}
                  />
                }
              >
                <LeafForm block={leaf} upload={upload} onChange={(b) => setColumn(c, replaceAt(list, i, b))} />
              </Card>
            ))}
            <AddRow
              label="Add to this column"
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
        onAdd={(t) => onChange([...blocks, newBlock(t)])}
      />
    </div>
  );
}
