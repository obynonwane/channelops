import { removeCustomBotWebhook, ownBotTokenOf } from './telegram-connector.js';
import {
  channelsOnlyReachedBy,
  deleteLinksOf,
  rehomeChannelsFrom,
  removeChannelsOnlyHome,
} from '../repositories/channel-connections.js';
import { deleteBrandingsOf } from '../repositories/connection-brandings.js';
import { deleteAudienceLimitsOf } from '../repositories/connection-audiences.js';
import { clearViaConnection } from '../repositories/connections.js';
import { disconnectConnectionAtomically, getPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';

const PREVIEW_LIMIT = 50;

export const SHARED_CANNOT_BE_DELETED = 'This is the ChannelOps bot. It is shared, so it cannot be deleted.';

/** The ChannelOps bot and app are shared by every organisation; only a customer's own bot or app can be deleted. */
export function isSharedConnection(conn: { platform: string; meta: unknown }): boolean {
  const meta = (conn.meta ?? {}) as Record<string, unknown>;
  if (conn.platform === 'telegram') return meta['sharedBot'] !== false;
  if (conn.platform === 'slack') return meta['ownApp'] !== true;
  return true;
}

export function isManagedByChannelOps(meta: unknown): boolean {
  return (meta as { managedByChannelOps?: unknown } | null)?.managedByChannelOps === true;
}

export async function deletePreview(db: Db, orgId: string, connectionId: string) {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  if (!conn) return 'not_found' as const;
  if (isSharedConnection(conn)) return 'shared' as const;
  const only = await channelsOnlyReachedBy(db, orgId, connectionId, PREVIEW_LIMIT);
  return {
    name: conn.name,
    platform: conn.platform as Platform,
    channelsRemoved: only.channels,
    channelsRemovedTotal: only.total,
    alsoRemoved: [
      'its name, picture and description (and any a Space gave it)',
      'its limits to audiences',
      'its stored keys',
    ],
  };
}

/**
 * Deletes a bot or app. Channels another bot or app is in move to it; channels only this one reached are removed from
 * lists and sends. Delivery history stays. Its look, links, audience limits and keys go.
 */
export async function deleteConnection(db: Db, orgId: string, connectionId: string) {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  if (!conn) return 'not_found' as const;
  if (isSharedConnection(conn)) return 'shared' as const;
  const token = conn.platform === 'telegram' ? ownBotTokenOf(conn.meta) : undefined;
  await db.transaction(async (tx) => {
    await rehomeChannelsFrom(tx, orgId, connectionId);
    await removeChannelsOnlyHome(tx, orgId, connectionId);
    await deleteLinksOf(tx, orgId, connectionId);
    await deleteBrandingsOf(tx, orgId, connectionId);
    await deleteAudienceLimitsOf(tx, orgId, connectionId);
    await clearViaConnection(tx, orgId, connectionId);
  });
  await disconnectConnectionAtomically(db, orgId, conn.platform as Platform, connectionId);
  if (token) await removeCustomBotWebhook(token).catch(() => undefined);
  return 'deleted' as const;
}
