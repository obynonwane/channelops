import { z } from 'zod';
import { getDb } from '../../database.js';
import { canManageSpace } from '../../lib/space-access.js';
import type { Db } from '../../db/index.js';
import { rememberHomeSpaceFromState } from '../../services/channel-home.js';
import { getActiveSpace } from '../../repositories/spaces.js';

export const installQuery = z.object({ spaceId: z.string().uuid().optional() });

/** Answers for an install that names a space the person may not add channels to; null when it is fine. */
export async function refuseSpaceTheCallerCannotManage(
  caller: { userId: string; orgId: string; orgRole: string | null | undefined },
  spaceId: string | undefined,
): Promise<{ status: 400 | 403; error: string } | null> {
  if (!spaceId) return null;
  const db = getDb();
  if (!(await getActiveSpace(db, caller.orgId, spaceId))) return { status: 400, error: 'That team was not found.' };
  if (!(await canManageSpace(db, caller.userId, caller.orgRole, spaceId))) {
    return { status: 403, error: 'You do not have access to add channels to that team.' };
  }
  return null;
}

/** The connection is already saved; a failure here must not turn a connected workspace into a failed one. */
export async function saveHomeSpace(db: Db, orgId: string, connectionId: string, state: string): Promise<void> {
  try {
    await rememberHomeSpaceFromState(db, orgId, connectionId, state);
  } catch (err) {
    console.error('[OAuth] could not save the home space:', err);
  }
}
