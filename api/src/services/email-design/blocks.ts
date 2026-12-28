import { z } from 'zod';
import { MARKER_TEXT_MESSAGE, hexColour, imageAddress, noMarker, plainText } from './primitives.js';

export const MAX_BLOCKS = 50;
export const MAX_TABLE_COLUMNS = 8;
export const MAX_TABLE_ROWS = 200;
const MAX_CELL = 500;
const MAX_BLOCKS_JSON = 200_000;

const webAddress = z
  .string()
  .max(2000)
  .refine((value) => {
    try {
      const { protocol } = new URL(value);
      return protocol === 'https:' || protocol === 'http:';
    } catch {
      return false;
    }
  }, 'A link must start with http:// or https://.')
  .refine(noMarker, MARKER_TEXT_MESSAGE);

const style = {
  background: hexColour.nullable().default(null),
  padding: z.enum(['none', 'small', 'medium', 'large']).default('medium'),
  align: z.enum(['left', 'center', 'right']).default('left'),
};

const textBlock = z.object({ type: z.literal('text'), text: plainText(5000), ...style });
const imageBlock = z
  .object({
    type: z.literal('image'),
    url: imageAddress,
    alt: plainText(200),
    decorative: z.boolean().default(false),
    link: webAddress.nullable().default(null),
    width: z.enum(['small', 'medium', 'full']).default('full'),
    ...style,
  })
  .refine((b) => b.decorative || b.alt.trim() !== '', { message: 'Describe the picture, or mark it as decoration.' });
const buttonBlock = z.object({ type: z.literal('button'), label: plainText(80), url: webAddress, ...style });
const dividerBlock = z.object({ type: z.literal('divider'), ...style });
const spacerBlock = z.object({
  type: z.literal('spacer'),
  size: z.enum(['small', 'medium', 'large']).default('medium'),
});
const messageBlock = z.object({ type: z.literal('message'), ...style });

const leafBlock = z.discriminatedUnion('type', [textBlock, imageBlock, buttonBlock]);
const columnsBlock = z.object({
  type: z.literal('columns'),
  columns: z.array(z.array(leafBlock).max(5)).min(2).max(3),
  ...style,
});

const tableBlock = z
  .object({
    type: z.literal('table'),
    header: z.boolean().default(true),
    striped: z.boolean().default(false),
    aligns: z
      .array(z.enum(['left', 'center', 'right']))
      .min(1)
      .max(MAX_TABLE_COLUMNS),
    rows: z
      .array(z.array(plainText(MAX_CELL)))
      .min(1)
      .max(MAX_TABLE_ROWS),
    ...style,
  })
  .refine((t) => t.rows.every((row) => row.length === t.aligns.length), {
    message: 'Every row of a table needs the same number of columns.',
  });

export const blockSchema = z.discriminatedUnion('type', [
  messageBlock,
  textBlock,
  imageBlock,
  buttonBlock,
  dividerBlock,
  spacerBlock,
  columnsBlock,
  tableBlock,
]);
export const blocksSchema = z
  .array(blockSchema)
  .max(MAX_BLOCKS, `An email can have up to ${MAX_BLOCKS} blocks.`)
  .refine((blocks) => blocks.filter((b) => b.type === 'message').length <= 1, {
    message: 'The message can only be placed once.',
  })
  .refine((blocks) => JSON.stringify(blocks).length <= MAX_BLOCKS_JSON, {
    message: 'These blocks hold too much. Remove some text or rows.',
  });

export type Block = z.infer<typeof blockSchema>;
export type LeafBlock = z.infer<typeof leafBlock>;
export type TableBlock = z.infer<typeof tableBlock>;

/** Every picture used by the blocks, including those inside columns. */
export function blockImageAddresses(blocks: Block[]): string[] {
  const urls: string[] = [];
  for (const block of blocks) {
    if (block.type === 'image') urls.push(block.url);
    if (block.type === 'columns')
      for (const leaf of block.columns.flat()) if (leaf.type === 'image') urls.push(leaf.url);
  }
  return urls;
}

/** A table as lines of text with the columns lined up, for every platform that cannot show a table. */
export function tableAsText(table: Pick<TableBlock, 'rows' | 'aligns' | 'header'>): string {
  const widths = table.aligns.map((_, c) => Math.max(...table.rows.map((r) => Array.from(r[c] ?? '').length)));
  const pad = (value: string, c: number) => {
    const align = table.aligns[c];
    const room = widths[c]! - Array.from(value).length;
    if (align === 'right') return ' '.repeat(room) + value;
    if (align === 'center') return ' '.repeat(Math.floor(room / 2)) + value + ' '.repeat(Math.ceil(room / 2));
    return value + ' '.repeat(room);
  };
  const lines = table.rows.map((row) => row.map(pad).join('  ').trimEnd());
  if (table.header && lines.length > 1) lines.splice(1, 0, widths.map((w) => '-'.repeat(w)).join('  '));
  return lines.join('\n');
}

const leafText = (b: LeafBlock): string => {
  if (b.type === 'text') return b.text.trim();
  if (b.type === 'button') return `${b.label}: ${b.url}`;
  return b.decorative ? '' : [b.alt, b.url, b.link ? `(${b.link})` : ''].filter(Boolean).join(' ');
};

/** What one block says in plain words; the message block says nothing of its own. */
function blockText(block: Block): string {
  if (block.type === 'table') return tableAsText(block);
  if (block.type === 'columns') return block.columns.flat().map(leafText).filter(Boolean).join('\n\n');
  if (block.type === 'text' || block.type === 'button' || block.type === 'image') return leafText(block);
  return '';
}

/** The plain-text copy of the email: the blocks in order, with the message where its block sits (first when none does). */
export function blocksAsText(blocks: Block[], messageText: string): string {
  const placed = blocks.some((b) => b.type === 'message') ? blocks : [{ type: 'message' as const } as Block, ...blocks];
  const parts = placed.map((b) => (b.type === 'message' ? messageText.trim() : blockText(b)));
  return parts.filter(Boolean).join('\n\n');
}

const fenced = (text: string) => {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
};

/**
 * The message for platforms that show no layout: the blocks in their order with the message where its block sits (first
 * when none does). A table keeps its columns in a code block.
 */
export function messageWithBlocksAsText(blocks: Block[], message: string): string {
  if (blocks.length === 0) return message;
  const part = (b: Block) => {
    if (b.type === 'message') return message;
    return b.type === 'table' ? fenced(tableAsText(b)) : blockText(b);
  };
  const placed = blocks.some((b) => b.type === 'message') ? blocks : [{ type: 'message' as const } as Block, ...blocks];
  return placed.map(part).filter(Boolean).join('\n\n');
}
