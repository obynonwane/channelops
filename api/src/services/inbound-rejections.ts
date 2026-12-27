import { cursorOf, pageOf } from '../lib/paging.js';
import { listRejectionsPage } from '../repositories/admin/inbound-rejections.js';
import type { Db } from '../db/index.js';

export async function rejectionsPage(db: Db, page: { limit: number; cursor?: string | undefined }) {
  const after = cursorOf(page.cursor, 'time');
  if (after === 'bad') return 'bad_cursor' as const;
  const rows = await listRejectionsPage(db, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return { items: items.map(({ sortKey: _sortKey, ...item }) => item), nextCursor };
}
