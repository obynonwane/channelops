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

type Reader = { rows: string[][]; cell: string; quoted: boolean };

function endCell(r: Reader) {
  r.rows[r.rows.length - 1]!.push(r.cell.trim());
  r.cell = '';
}

function readChar(r: Reader, ch: string, next: string | undefined, separator: string): number {
  if (r.quoted) {
    if (ch !== '"') r.cell += ch;
    else if (next === '"') {
      r.cell += '"';
      return 2;
    } else r.quoted = false;
    return 1;
  }
  if (ch === '"' && r.cell.trim() === '') r.quoted = true;
  else if (ch === separator) endCell(r);
  else if (ch === '\n') {
    endCell(r);
    r.rows.push([]);
  } else r.cell += ch;
  return 1;
}

/** Splits text pasted from a spreadsheet (tabs) or read from a CSV file (commas, quotes) into rows of cells. */
export function parseTable(input: string): string[][] {
  const text = input.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!text.trim()) return [];
  const reader: Reader = { rows: [[]], cell: '', quoted: false };
  const separator = text.split('\n', 1)[0]!.includes('\t') ? '\t' : ',';
  for (let i = 0; i < text.length;) i += readChar(reader, text[i]!, text[i + 1], separator);
  endCell(reader);
  const width = reader.rows.reduce((most, r) => Math.max(most, r.length), 0);
  return reader.rows.map((r) => [...r, ...Array<string>(width - r.length).fill('')]);
}

/** A table as lines of text with the columns lined up, for every platform that cannot show a table. */
export function tableAsText(table: Pick<TableBlock, 'rows' | 'aligns' | 'header'>): string {
  const widths = table.aligns.map((_, c) => Math.max(...table.rows.map((r) => (r[c] ?? '').length)));
  const pad = (value: string, c: number) => {
    const align = table.aligns[c];
    const room = widths[c]! - value.length;
    if (align === 'right') return ' '.repeat(room) + value;
    if (align === 'center') return ' '.repeat(Math.floor(room / 2)) + value + ' '.repeat(Math.ceil(room / 2));
    return value + ' '.repeat(room);
  };
  const lines = table.rows.map((row) => row.map(pad).join('  ').trimEnd());
  if (table.header && lines.length > 1) lines.splice(1, 0, widths.map((w) => '-'.repeat(w)).join('  '));
  return lines.join('\n');
}

/** The plain-text copy and the text for platforms that show no layout. */
export function blocksAsText(blocks: Block[], messageText: string): string {
  const parts: string[] = [];
  const hasMessage = blocks.some((b) => b.type === 'message');
  if (!hasMessage) parts.push(messageText.trim());
  const leaf = (b: LeafBlock): string => {
    if (b.type === 'text') return b.text.trim();
    if (b.type === 'button') return `${b.label}: ${b.url}`;
    return b.decorative ? '' : [b.alt, b.url, b.link ? `(${b.link})` : ''].filter(Boolean).join(' ');
  };
  for (const block of blocks) {
    if (block.type === 'message') parts.push(messageText.trim());
    else if (block.type === 'table') parts.push(tableAsText(block));
    else if (block.type === 'columns') parts.push(...block.columns.flat().map(leaf));
    else if (block.type === 'text' || block.type === 'button' || block.type === 'image') parts.push(leaf(block));
  }
  return parts.filter(Boolean).join('\n\n');
}

/** What the blocks add for platforms that show no layout: the message is theirs already, and a table keeps its columns in a code block. */
export function blocksForOtherPlatforms(blocks: Block[]): string {
  const withoutMessage = blocks.filter((b) => b.type !== 'message');
  const parts = withoutMessage.map((b) =>
    b.type === 'table' ? `\`\`\`\n${tableAsText(b)}\n\`\`\`` : blocksAsText([b], ''),
  );
  return parts.filter(Boolean).join('\n\n');
}
