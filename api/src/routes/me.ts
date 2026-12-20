import { Hono } from 'hono';
import { getDb } from '../database.js';
import { getUserOrgRole, getUserTourSeen, markTourSeen } from '../repositories/users.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const meRoute = new Hono<HonoEnv>();
meRoute.use(orgContext);

meRoute.get('/', async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();
  const user = await getUserOrgRole(db, userId, orgId);
  return c.json({ orgRole: user?.orgRole ?? null, tourSeen: await getUserTourSeen(db, userId, orgId) });
});

meRoute.post('/tour', async (c) => {
  await markTourSeen(getDb(), c.get('userId'), c.get('orgId'));
  return c.json({ ok: true });
});
