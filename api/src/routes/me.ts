import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb, getOwnerDb } from '../database.js';
import { getSpaceChosenAt, getUserOrgRole, getUserTourSeen, markTourSeen } from '../repositories/users.js';
import { mfaSetupRequired } from '../repositories/two-factor.js';
import { listSpacesForUser } from '../repositories/spaces.js';
import { chooseSpace } from '../services/space-join-requests.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const meRoute = new Hono<HonoEnv>();
meRoute.use(orgContext);

meRoute.get('/', async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();
  const user = await getUserOrgRole(db, userId, orgId);
  const chosenAt = await getSpaceChosenAt(db, userId, orgId);
  const hasSpace = (await listSpacesForUser(db, userId, orgId)).length > 0;
  return c.json({
    orgRole: user?.orgRole ?? null,
    tourSeen: await getUserTourSeen(db, userId, orgId),
    spaceChosen: chosenAt !== null && hasSpace,
    twoFactorSetupRequired: await mfaSetupRequired(getOwnerDb(), userId, orgId),
  });
});

meRoute.post('/tour', async (c) => {
  await markTourSeen(getDb(), c.get('userId'), c.get('orgId'));
  return c.json({ ok: true });
});

meRoute.post('/space-choice', zValidator('json', z.object({ spaceId: z.string().uuid() })), async (c) => {
  const { spaceId } = c.req.valid('json');
  if (!(await chooseSpace(getDb(), c.get('orgId'), c.get('userId'), spaceId))) {
    return c.json({ error: 'Space not found' }, 404);
  }
  return c.json({ ok: true, spaceId });
});
