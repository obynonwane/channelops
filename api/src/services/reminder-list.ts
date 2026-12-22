import type { Db } from '../db/index.js';
import { listReminderConfigsPage, type ReminderListFilter } from '../repositories/reminders.js';
import { cursorOf, pageOf } from '../lib/paging.js';

export async function remindersPage(
  db: Db,
  orgId: string,
  filter: ReminderListFilter,
  page: { limit: number; cursor?: string | undefined },
) {
  const after = cursorOf(page.cursor, 'time');
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listReminderConfigsPage(db, orgId, filter, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return {
    reminders: items.map(({ sortKey: _sortKey, ...reminder }) => reminder),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}
