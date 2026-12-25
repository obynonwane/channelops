import type { Context } from 'hono';
import { getDb } from '../database.js';
import { getPartner } from '../repositories/partners.js';
import { getSpace } from '../repositories/spaces.js';
import type { HonoEnv } from '../hono-types.js';
import { callerOf, canOperateSpace, canSeeSpace } from './space-access.js';

const NOT_OPERATOR = { error: 'You need to be an operator in this space to do this.' };

/** A partner of a Space the caller cannot see is not found; changing one needs the Operator role of its Space. */
export async function partnerFor(c: Context<HonoEnv>, partnerId: string, change: boolean) {
  const db = getDb();
  const caller = callerOf(c);
  const partner = await getPartner(db, caller.orgId, partnerId);
  if (!partner || !(await canSeeSpace(db, caller, partner.spaceId))) {
    return { response: c.json({ error: 'Partner not found' }, 404) };
  }
  if (change && !(await canOperateSpace(db, caller.userId, caller.orgRole, partner.spaceId))) {
    return { response: c.json(NOT_OPERATOR, 403) };
  }
  return { partner };
}

/** A Space the caller cannot see is not found; changing what belongs to it needs the Operator role. */
export async function spaceFor(c: Context<HonoEnv>, spaceId: string, change: boolean) {
  const db = getDb();
  const caller = callerOf(c);
  const space = await getSpace(db, spaceId, caller.orgId);
  if (!space || !(await canSeeSpace(db, caller, spaceId))) {
    return { response: c.json({ error: 'Space not found' }, 404) };
  }
  if (change && !(await canOperateSpace(db, caller.userId, caller.orgRole, spaceId))) {
    return { response: c.json(NOT_OPERATOR, 403) };
  }
  return { space };
}
