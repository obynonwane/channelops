import { z } from 'zod';
import { getDb } from '../../database.js';
import { canManageSpace } from '../../lib/space-access.js';
import { getSpace } from '../../repositories/spaces.js';

export const installQuery = z.object({ spaceId: z.string().uuid().optional() });

/** Answers for an install that names a space the person may not add channels to; null when it is fine. */
export async function refuseSpaceTheCallerCannotManage(
  caller: { userId: string; orgId: string; orgRole: string | null | undefined },
  spaceId: string | undefined,
): Promise<{ status: 400 | 403; error: string } | null> {
  if (!spaceId) return null;
  const db = getDb();
  if (!(await getSpace(db, spaceId, caller.orgId))) return { status: 400, error: 'That team was not found.' };
  if (!(await canManageSpace(db, caller.userId, caller.orgRole, spaceId))) {
    return { status: 403, error: 'You do not have access to add channels to that team.' };
  }
  return null;
}
