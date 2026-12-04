import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';
import { disconnectConnectionAtomically } from '../repositories/platform-connections.js';

export type DisconnectResult = 'not_found' | 'deleted' | 'disconnected';

/**
 * Disconnect one of the organisation's connections on a platform. Channels and their delivery history refer to the
 * connection, so one that has channels keeps its row, loses its credentials and is marked disconnected along with its
 * channels; one with none is deleted.
 */
export function disconnectConnection(
  db: Db,
  orgId: string,
  platform: Platform,
  connectionId: string,
): Promise<DisconnectResult> {
  return disconnectConnectionAtomically(db, orgId, platform, connectionId);
}
