import { Hono } from 'hono';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { users } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const meRoute = new Hono<HonoEnv>();
meRoute.use(orgContext);

meRoute.get('/', async (c) => {
  const userId = c.get('userId');
  const orgId = c.get('orgId');
  const db = getDb();
  const user = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { orgRole: true },
  });
  return c.json({ orgRole: user?.orgRole ?? null });
});
