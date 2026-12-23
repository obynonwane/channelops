import type { Db } from '../db/index.js';
import { cursorOf, pageOf } from '../lib/paging.js';
import {
  countChannelsByConnection,
  listConnectionChannelsPage,
  listConnectionExternalIdsBatch,
} from '../repositories/connection-channels.js';

export const CONNECTION_PREVIEW = 5;
const BATCH = 200;

function publicRow({ sortKey: _sortKey, ...row }: { sortKey: string }) {
  return row;
}

export async function connectionChannelsPage(
  db: Db,
  orgId: string,
  connectionId: string,
  page: { limit: number; cursor?: string | undefined; q?: string | undefined },
) {
  const after = cursorOf(page.cursor);
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listConnectionChannelsPage(db, orgId, connectionId, {
    limit: page.limit,
    after,
    q: page.q,
  });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return { channels: items.map(publicRow), nextCursor, total };
}

/** Each connection with its channel count and only its first few channels, so a connection with thousands stays one small row. */
export async function withChannelPreviews<T extends { id: string }>(db: Db, orgId: string, connections: T[]) {
  const counts = await countChannelsByConnection(
    db,
    orgId,
    connections.map((conn) => conn.id),
  );
  return Promise.all(
    connections.map(async (conn) => {
      const { rows } = await listConnectionChannelsPage(db, orgId, conn.id, {
        limit: CONNECTION_PREVIEW,
        countTotal: false,
      });
      return {
        ...conn,
        channels: rows.slice(0, CONNECTION_PREVIEW).map(publicRow),
        channelCount: counts.get(conn.id) ?? 0,
      };
    }),
  );
}

/** The platform id of every live channel under a connection, read in batches. */
export async function externalIdsOfConnection(db: Db, orgId: string, connectionId: string) {
  const all: string[] = [];
  let afterExternalId: string | undefined;
  for (;;) {
    const batch = await listConnectionExternalIdsBatch(db, orgId, connectionId, { limit: BATCH, afterExternalId });
    all.push(...batch);
    const last = batch[batch.length - 1];
    if (batch.length < BATCH || last === undefined) return all;
    afterExternalId = last;
  }
}

/** The id of every live channel under a connection, read in batches. */
export async function channelIdsOfConnection(db: Db, orgId: string, connectionId: string) {
  const all: string[] = [];
  let after: { v: string; id: string } | undefined;
  for (;;) {
    const { rows } = await listConnectionChannelsPage(db, orgId, connectionId, { limit: BATCH, after });
    const batch = rows.slice(0, BATCH);
    all.push(...batch.map((row) => row.id));
    const last = batch[batch.length - 1];
    if (rows.length <= BATCH || !last) return all;
    after = { v: last.sortKey, id: last.id };
  }
}
