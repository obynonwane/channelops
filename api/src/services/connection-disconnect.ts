import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';
import {
  deletePlatformConnection,
  getPlatformConnection,
  markConnectionDisconnected,
} from '../repositories/platform-connections.js';
import { listChannelSummariesByConnection, upsertChannelHealth } from '../repositories/channels.js';

export type DisconnectResult = 'not_found' | 'deleted' | 'disconnected';

/**
 * Disconnect one of the organisation's connections on a platform. Channels and their delivery history refer to the
 * connection, so one that has channels keeps its row, loses its credentials and is marked disconnected along with its
 * channels; one with none is deleted.
 */
export async function disconnectConnection(
  db: Db,
  orgId: string,
  platform: Platform,
  connectionId: string,
): Promise<DisconnectResult> {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  if (!conn || conn.platform !== platform) return 'not_found';

  const owned = await listChannelSummariesByConnection(db, conn.id);
  if (owned.length === 0) {
    await deletePlatformConnection(db, conn.id, orgId);
    return 'deleted';
  }

  await markConnectionDisconnected(db, conn.id, orgId);
  for (const channel of owned) await upsertChannelHealth(db, channel.id, 'disconnected');
  return 'disconnected';
}
