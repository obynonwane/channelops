import { listSpacesForUser, removeSpaceMember } from '../repositories/spaces.js';
import type { Db } from '../db/index.js';

export const LAST_SPACE = 'You need to be in at least one Space. Join another first.';

/** Someone must stay in at least one Space, so the last one cannot be left. */
export async function leaveSpace(
  db: Db,
  orgId: string,
  userId: string,
  spaceId: string,
): Promise<'left' | 'last_space'> {
  const mine = await listSpacesForUser(db, userId, orgId);
  if (mine.length <= 1 && mine.some((s) => s.id === spaceId)) return 'last_space';
  await removeSpaceMember(db, spaceId, userId);
  return 'left';
}
