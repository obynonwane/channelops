import { z } from 'zod';

export const PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_CURSOR_LENGTH = 4000;

export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(PAGE_SIZE),
  cursor: z.string().max(MAX_CURSOR_LENGTH).optional(),
});

export const searchQuery = z.string().max(MAX_SEARCH_LENGTH).optional();

/** The last row of a page: its sort value as the database wrote it, then its id. */
export type PageCursor = { v: string; id: string };

export const BAD_CURSOR_MESSAGE = 'That page is no longer available. Search again.';

export function encodeCursor(cursor: PageCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

const UUID = z.string().uuid();
const POSTGRES_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:?\d{2})?$/;

export function decodeCursor(text: string): PageCursor | undefined {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const { v, id } = parsed as Record<string, unknown>;
    return typeof v === 'string' && UUID.safeParse(id).success ? { v, id: id as string } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A missing cursor is the first page; a cursor that cannot be read is `'bad'`. A list sorted by a timestamp passes
 * `'time'`, so a sort value the database could not cast is refused here and not as a server error.
 */
export function cursorOf(text: string | undefined, sortsBy: 'text' | 'time' = 'text'): PageCursor | undefined | 'bad' {
  if (!text) return undefined;
  const cursor = decodeCursor(text);
  if (!cursor || (sortsBy === 'time' && !POSTGRES_TIMESTAMP.test(cursor.v))) return 'bad';
  return cursor;
}

/** Rows read with `limit + 1`: the extra row only says there is another page. */
export function pageOf<T extends { id: string }>(rows: T[], limit: number, sortValue: (row: T) => string) {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  const nextCursor = rows.length > limit && last ? encodeCursor({ v: sortValue(last), id: last.id }) : null;
  return { items, nextCursor };
}

export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

/** The count that goes with a first page: nothing on later pages. */
export function firstPageTotal(
  page: { after?: PageCursor | undefined; skipTotal?: boolean | undefined },
  count: () => Promise<{ n: number }[]>,
) {
  return page.after || page.skipTotal ? Promise.resolve(undefined) : count().then((rows) => rows[0]?.n);
}

type PageRead<R> = (page: {
  limit: number;
  after: PageCursor | undefined;
}) => Promise<{ rows: R[]; total?: number | undefined }>;

/** Reads one page: refuses a cursor that cannot be read, drops the sort value from each row, and adds `total` on the first page. */
export async function readPage<R extends { id: string; sortKey: string }>(
  page: { limit: number; cursor?: string | undefined },
  sortsBy: 'text' | 'time',
  read: PageRead<R>,
) {
  const after = cursorOf(page.cursor, sortsBy);
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await read({ limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return {
    items: items.map(({ sortKey: _sortKey, ...item }) => item),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}
