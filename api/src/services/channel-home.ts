import type { Db } from '../db/index.js';
import { readOAuthStateSpace } from '../lib/oauth-state-space.js';
import { assignUnplacedChannelsOfConnection } from '../repositories/channels.js';
import { getPlatformConnection, updatePlatformConnectionMeta } from '../repositories/platform-connections.js';
import { getActiveSpace, listActiveSpaces } from '../repositories/spaces.js';

/** Remembers the space a connection was made for, so the channels it brings in land there. */
export async function setConnectionHomeSpace(db: Db, orgId: string, connectionId: string, spaceId: string) {
  const [connection, space] = await Promise.all([
    getPlatformConnection(db, connectionId, orgId),
    getActiveSpace(db, orgId, spaceId),
  ]);
  if (!connection || !space) return;
  const meta = (connection.meta ?? {}) as Record<string, unknown>;
  await updatePlatformConnectionMeta(db, connectionId, orgId, { ...meta, homeSpaceId: space.id });
}

/**
 * Puts the channels of a connection that are in no space into its home space, else into the organisation's only
 * space. With several spaces and no home space they stay in none.
 */
export async function placeConnectionChannelsInHomeSpace(db: Db, orgId: string, connectionId: string) {
  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return;
  const homeId = (connection.meta as Record<string, unknown> | null)?.['homeSpaceId'];
  const home = typeof homeId === 'string' ? await getActiveSpace(db, orgId, homeId) : undefined;
  const space = home ?? (await onlyActiveSpace(db, orgId));
  if (space) await assignUnplacedChannelsOfConnection(db, orgId, connectionId, space);
}

async function onlyActiveSpace(db: Db, orgId: string) {
  const all = await listActiveSpaces(db, orgId);
  return all.length === 1 ? all[0] : undefined;
}

/** After a verified OAuth callback: the space the person was working in when they started becomes the home space. */
export async function rememberHomeSpaceFromState(db: Db, orgId: string, connectionId: string, state: string) {
  const spaceId = readOAuthStateSpace(state);
  if (spaceId) await setConnectionHomeSpace(db, orgId, connectionId, spaceId);
}
