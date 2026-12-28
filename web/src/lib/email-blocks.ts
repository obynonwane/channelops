export type BlockStyle = {
  background: string | null;
  padding: 'none' | 'small' | 'medium' | 'large';
  align: 'left' | 'center' | 'right';
};
export type Align = BlockStyle['align'];

export type TextBlock = { type: 'text'; text: string } & BlockStyle;
export type ImageBlock = {
  type: 'image';
  url: string;
  alt: string;
  decorative: boolean;
  link: string | null;
  width: 'small' | 'medium' | 'full';
} & BlockStyle;
export type ButtonBlock = { type: 'button'; label: string; url: string } & BlockStyle;
export type LeafBlock = TextBlock | ImageBlock | ButtonBlock;
export type TableBlock = {
  type: 'table';
  header: boolean;
  striped: boolean;
  aligns: Align[];
  rows: string[][];
} & BlockStyle;
export type Block =
  | LeafBlock
  | TableBlock
  | ({ type: 'message' } & BlockStyle)
  | ({ type: 'divider' } & BlockStyle)
  | { type: 'spacer'; size: 'small' | 'medium' | 'large' }
  | ({ type: 'columns'; columns: LeafBlock[][] } & BlockStyle);

export const MAX_BLOCKS = 50;
export const MAX_COLUMNS = 8;
export const MAX_ROWS = 200;

export const BLOCK_NAMES: Record<Block['type'], string> = {
  message: 'Your message',
  text: 'Text',
  image: 'Picture',
  button: 'Button',
  divider: 'Dividing line',
  spacer: 'Space',
  columns: 'Columns',
  table: 'Table',
};
export const LEAF_TYPES = ['text', 'image', 'button'] as const;
export const ADDABLE: Block['type'][] = ['text', 'image', 'button', 'table', 'columns', 'divider', 'spacer', 'message'];

const style = (): BlockStyle => ({ background: null, padding: 'medium', align: 'left' });

export function newLeaf(type: LeafBlock['type']): LeafBlock {
  if (type === 'text') return { type, text: '', ...style() };
  if (type === 'button') return { type, label: 'Read more', url: '', ...style() };
  return { type, url: '', alt: '', decorative: false, link: null, width: 'full', ...style() };
}

export function newBlock(type: Block['type']): Block {
  if (type === 'spacer') return { type, size: 'medium' };
  if (type === 'divider' || type === 'message') return { type, ...style() };
  if (type === 'columns') return { type, columns: [[newLeaf('text')], [newLeaf('text')]], ...style() };
  if (type === 'table')
    return {
      type,
      header: true,
      striped: false,
      aligns: ['left', 'left'],
      rows: [
        ['', ''],
        ['', ''],
      ],
      ...style(),
    };
  return newLeaf(type);
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}

export const without = <T>(list: T[], at: number): T[] => list.filter((_, i) => i !== at);
export const replaceAt = <T>(list: T[], at: number, item: T): T[] => list.map((x, i) => (i === at ? item : x));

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

/** Cells pasted from a spreadsheet (tabs) or read from a CSV file, as rows of equal length. */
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

/** What a pasted or imported sheet becomes: kept within the table limits, with the reason when it was cut. */
export function fitTable(rows: string[][]): { rows: string[][]; note: string } {
  const cutRows = rows.length > MAX_ROWS;
  const cutColumns = (rows[0]?.length ?? 0) > MAX_COLUMNS;
  const fitted = rows.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLUMNS));
  const parts = [cutRows && `up to ${MAX_ROWS} rows`, cutColumns && `up to ${MAX_COLUMNS} columns`];
  const kept = parts.filter(Boolean).join(' and ');
  return { rows: fitted, note: kept ? `A table can hold ${kept}, so the rest was left out.` : '' };
}
