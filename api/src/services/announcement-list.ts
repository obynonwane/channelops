import type { Db } from '../db/index.js';
import { listAnnouncementsPage, type AnnouncementListFilter } from '../repositories/announcements.js';
import { cursorOf, encodeCursor } from '../lib/paging.js';

export async function announcementsPage(
  db: Db,
  orgId: string,
  filter: AnnouncementListFilter,
  page: { limit: number; cursor?: string | undefined },
) {
  const after = cursorOf(page.cursor);
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listAnnouncementsPage(db, orgId, filter, { limit: page.limit, after });
  const shown = rows.slice(0, page.limit);
  const last = shown[shown.length - 1];
  const nextCursor = rows.length > page.limit && last ? encodeCursor({ v: last.sortKey, id: last.id }) : null;
  return {
    announcements: shown.map(({ sortKey: _sortKey, ...announcement }) => announcement),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}
