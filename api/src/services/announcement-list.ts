import type { Db } from '../db/index.js';
import { listAnnouncementsPage, type AnnouncementListFilter } from '../repositories/announcements.js';
import { cursorOf, pageOf } from '../lib/paging.js';

export async function announcementsPage(
  db: Db,
  orgId: string,
  filter: AnnouncementListFilter,
  page: { limit: number; cursor?: string | undefined },
) {
  const after = cursorOf(page.cursor, 'time');
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listAnnouncementsPage(db, orgId, filter, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return {
    announcements: items.map(({ sortKey: _sortKey, ...announcement }) => announcement),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}
