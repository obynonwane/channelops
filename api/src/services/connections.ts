import { readPage } from '../lib/paging.js';
import { listConnectionsPage } from '../repositories/connections.js';
import { brandingsOfConnections } from '../repositories/connection-brandings.js';
import { channelStatsByConnection } from '../repositories/channel-connections.js';
import { getPlatformConnection, mergePlatformConnectionMeta } from '../repositories/platform-connections.js';
import { isManagedByChannelOps, isSharedConnection } from './connection-delete.js';
import type { Db, DbOrTx } from '../db/index.js';
import type { Platform } from '../types/index.js';

export async function connectionsPage(
  db: DbOrTx,
  orgId: string,
  platform: Platform | undefined,
  page: { limit: number; cursor?: string | undefined },
) {
  const result = await readPage(page, 'time', (p) => listConnectionsPage(db, orgId, platform, p));
  if (result === 'bad_cursor') return result;
  const ids = result.items.map((c) => c.id);
  const [looks, counts] = await Promise.all([
    brandingsOfConnections(db, orgId, ids),
    channelStatsByConnection(db, orgId, ids),
  ]);
  const items = result.items.map(({ meta, ...c }) => {
    const own = looks.find((l) => l.connectionId === c.id && l.spaceId === null);
    return {
      ...c,
      shared: isSharedConnection({ platform: c.platform, meta }),
      managedByChannelOps: isManagedByChannelOps(meta),
      showNameLine: (meta as { showNameLine?: unknown } | null)?.showNameLine !== false,
      channelCount: counts.get(c.id)?.total ?? 0,
      needsAttention: counts.get(c.id)?.needsAttention ?? 0,
      look: own
        ? { displayName: own.displayName, description: own.description, logoUrl: own.logoUrl }
        : { displayName: null, description: null, logoUrl: null },
      spaceLooks: looks.filter((l) => l.connectionId === c.id && l.spaceId !== null).length,
    };
  });
  return { ...result, items };
}

export type NameLineOutcome = { ok: true } | { ok: false; status: 400 | 404; error: string };

/** Whether the shared ChannelOps bot opens a Telegram message with the organisation's name. */
export async function setNameLine(
  db: Db,
  orgId: string,
  connectionId: string,
  show: boolean,
): Promise<NameLineOutcome> {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  if (!conn) return { ok: false, status: 404, error: 'We could not find that bot or app.' };
  if (conn.platform !== 'telegram' || !isSharedConnection(conn)) {
    return { ok: false, status: 400, error: 'Only the shared ChannelOps bot has this setting.' };
  }
  await mergePlatformConnectionMeta(db, connectionId, orgId, { showNameLine: show });
  return { ok: true };
}
