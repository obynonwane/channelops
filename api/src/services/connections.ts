import { readPage } from '../lib/paging.js';
import { listConnectionsPage } from '../repositories/connections.js';
import { brandingsOfConnections } from '../repositories/connection-brandings.js';
import { channelStatsByConnection } from '../repositories/channel-connections.js';
import { isSharedConnection } from './connection-delete.js';
import type { DbOrTx } from '../db/index.js';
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
      managedByChannelOps: (meta as { managedByChannelOps?: unknown } | null)?.managedByChannelOps === true,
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
