import type { Context } from 'hono';
import { getDb } from '../database.js';
import { getEndpointMonitor } from '../repositories/endpoint-monitor-mappings.js';
import type { HonoEnv } from '../hono-types.js';
import { callerOf, canManageSpace, canSeeSpace } from './space-access.js';

export const NO_ACCESS_TO_MANAGE_MONITORS = 'You do not have access to manage monitors in that Space.';

/**
 * A monitor of a Space the caller cannot see is not found; one they may see but are not Space Admin of is forbidden,
 * because URLs and credentials can sit in it.
 */
export async function monitorAccess(c: Context<HonoEnv>, id: string, notFound = 'Not found') {
  const db = getDb();
  const monitor = await getEndpointMonitor(db, c.get('orgId'), id);
  if (!monitor || !(await canSeeSpace(db, callerOf(c), monitor.spaceId))) {
    return { error: c.json({ error: notFound }, 404) };
  }
  if (!(await canManageSpace(db, c.get('userId'), c.get('orgRole'), monitor.spaceId))) {
    return { error: c.json({ error: NO_ACCESS_TO_MANAGE_MONITORS }, 403) };
  }
  return { monitor };
}

/** The error a Space choice answers with: a 403 says plainly that monitors need Space Admin. */
export function spaceChoiceError(space: { error: string; status: 400 | 403 | 404 }) {
  return { error: space.status === 403 ? NO_ACCESS_TO_MANAGE_MONITORS : space.error };
}
