import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  getSpaceChosenAt,
  getUserOrgRole,
  getUserTourSeen,
  markSpaceChosen,
  markTourSeen,
} from '../repositories/users.js';
import { getSpaceMember, listSpacesForUser } from '../repositories/spaces.js';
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
  });
});

meRoute.post('/tour', async (c) => {
  await markTourSeen(getDb(), c.get('userId'), c.get('orgId'));
  return c.json({ ok: true });
});

meRoute.post('/space-choice', zValidator('json', z.object({ spaceId: z.string().uuid() })), async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId } = c.req.valid('json');
  const spacesOfPerson = await listSpacesForUser(db, userId, orgId);
  if (!spacesOfPerson.some((s) => s.id === spaceId) || !(await getSpaceMember(db, spaceId, userId))) {
    return c.json({ error: 'Space not found' }, 404);
  }
  await markSpaceChosen(db, userId, orgId);
  return c.json({ ok: true, spaceId });
});
