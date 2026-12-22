import type { Db } from '../db/index.js';
import { listConversationsPage, type ConversationFilter } from '../repositories/conversations.js';
import { cursorOf, pageOf } from '../lib/paging.js';

export async function conversationsPage(
  db: Db,
  orgId: string,
  filter: ConversationFilter,
  page: { limit: number; cursor?: string | undefined },
) {
  const after = cursorOf(page.cursor, 'time');
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listConversationsPage(db, orgId, filter, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return {
    conversations: items.map(({ sortKey: _sortKey, ...conversation }) => conversation),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}
