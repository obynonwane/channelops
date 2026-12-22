import type { Db } from '../db/index.js';
import { listBlockedPage, type BlockListFilter } from '../repositories/block-list.js';
import { cursorOf, pageOf } from '../lib/paging.js';

export async function blockedPage(
  db: Db,
  orgId: string,
  filter: BlockListFilter,
  page: { limit: number; cursor?: string | undefined },
) {
  const after = cursorOf(page.cursor, 'time');
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listBlockedPage(db, orgId, filter, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return {
    items: items.map(({ sortKey: _sortKey, ...item }) => item),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}
