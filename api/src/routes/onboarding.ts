import { Hono } from 'hono';
import { sql, eq, and } from 'drizzle-orm';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { channels, users } from '../db/schema.js';
import type { HonoEnv } from '../hono-types.js';

export const onboardingRoute = new Hono<HonoEnv>();

onboardingRoute.use(orgContext);

// GET /api/onboarding/status
// Returns completion state for the 3-step new-org checklist.
onboardingRoute.get('/status', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [chanRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.env, 'live')));
  const channelConnected = (chanRow?.n ?? 0) > 0;

  const [testRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.env, 'test')));
  const testSent = (testRow?.n ?? 0) > 0;

  const [memberRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.orgId, orgId));
  const teammateInvited = (memberRow?.n ?? 1) > 1;

  const complete = channelConnected && testSent && teammateInvited;

  return c.json({ channelConnected, testSent, teammateInvited, complete });
});
