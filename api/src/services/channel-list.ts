import type { Db } from '../db/index.js';
import { channelHealthSummary, listChannelsPage, type ChannelListFilter } from '../repositories/channel-list.js';
import { assignLooseChannelsToOnlySpace } from '../repositories/channels.js';
import { channelScores } from '../repositories/channel-stats.js';
import { cursorOf, pageOf } from '../lib/paging.js';

export async function channelsPage(
  db: Db,
  orgId: string,
  filter: ChannelListFilter,
  page: { limit: number; cursor?: string | undefined; spaceId?: string | undefined },
) {
  const after = cursorOf(page.cursor);
  if (after === 'bad') return 'bad_cursor' as const;
  if (page.spaceId && !page.cursor) await assignLooseChannelsToOnlySpace(db, orgId, page.spaceId);
  const { rows, total } = await listChannelsPage(db, orgId, filter, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  const scores = await channelScores(
    db,
    items.map((row) => row.id),
  );
  return {
    channels: items.map(({ sortKey: _sortKey, ...channel }) => ({ ...channel, score: scores.get(channel.id) })),
    nextCursor,
    ...(total !== undefined && { total }),
  };
}

export const channelHealthOf = (db: Db, orgId: string, scope: ChannelListFilter['scope']) =>
  channelHealthSummary(db, orgId, scope);
