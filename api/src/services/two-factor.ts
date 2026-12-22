import type { Db } from '../db/index.js';
import { getUserOrgRole } from '../repositories/users.js';
import { resetTwoFactorRows } from '../repositories/two-factor.js';
import { logActivity } from './activity.js';

export class TwoFactorResetError extends Error {
  constructor(
    message: string,
    readonly status: 403 | 404,
  ) {
    super(message);
  }
}

/** Turns off a member's two-factor sign-in, removes their secret and backup codes, and ends their sessions. */
export async function resetTwoFactor(
  db: Db,
  authDb: Db,
  input: { orgId: string; actorId: string; actorRole: string | null; targetUserId: string },
): Promise<void> {
  if (input.targetUserId === input.actorId) {
    throw new TwoFactorResetError('You cannot reset your own two-factor sign-in here.', 403);
  }
  const target = await getUserOrgRole(db, input.targetUserId, input.orgId);
  if (!target) throw new TwoFactorResetError('That person is not in your team.', 404);
  if (target.orgRole === 'org_owner' && input.actorRole !== 'org_owner') {
    throw new TwoFactorResetError('Only the owner can reset the owner.', 403);
  }
  await resetTwoFactorRows(authDb, input.targetUserId);
  await logActivity(db, {
    orgId: input.orgId,
    actorId: input.actorId,
    action: 'two_factor.reset',
    targetType: 'user',
    targetId: input.targetUserId,
  });
}
