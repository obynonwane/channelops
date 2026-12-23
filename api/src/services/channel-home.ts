import type { Db } from '../db/index.js';
import { readOAuthStateSpace } from '../lib/oauth-state-space.js';
import { assignUnplacedChannelsOfConnection } from '../repositories/channels.js';
import { getPlatformConnection, mergePlatformConnectionMeta } from '../repositories/platform-connections.js';
import { getActiveSpace, listActiveSpacesPage } from '../repositories/spaces.js';

/** Remembers the space a connection was made for, so the channels it brings in land there. */
export async function setConnectionHomeSpace(db: Db, orgId: string, connectionId: string, spaceId: string) {
  const [connection, space] = await Promise.all([
    getPlatformConnection(db, connectionId, orgId),
    getActiveSpace(db, orgId, spaceId),
  ]);
  if (!connection || !space) return;
  await mergePlatformConnectionMeta(db, connectionId, orgId, { homeSpaceId: space.id });
}

/**
 * Puts the given channels of a connection, those that are in no space, into its home space, else into the
 * organisation's only space. With several spaces and no home space they stay in none.
 */
export async function placeConnectionChannelsInHomeSpace(
  db: Db,
  orgId: string,
  connectionId: string,
  channelIds: string[],
) {
  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return;
  const homeId = (connection.meta as Record<string, unknown> | null)?.['homeSpaceId'];
  const home = typeof homeId === 'string' ? await getActiveSpace(db, orgId, homeId) : undefined;
  const space = home ?? (await onlyActiveSpace(db, orgId));
  if (space) await assignUnplacedChannelsOfConnection(db, orgId, connectionId, space, channelIds);
}

async function onlyActiveSpace(db: Db, orgId: string) {
  const { rows } = await listActiveSpacesPage(db, orgId, { limit: 2, skipTotal: true });
  return rows.length === 1 ? rows[0] : undefined;
}

/** After a verified OAuth callback: the space the person was working in when they started becomes the home space. */
export async function rememberHomeSpaceFromState(db: Db, orgId: string, connectionId: string, state: string) {
  const spaceId = readOAuthStateSpace(state);
  if (spaceId) await setConnectionHomeSpace(db, orgId, connectionId, spaceId);
}
