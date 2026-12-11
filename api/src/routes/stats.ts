import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { getOrgStats } from '../repositories/stats.js';
import { getTrialPause } from '../services/billing-account.js';
import type { HonoEnv } from '../hono-types.js';

export const statsRoute = new Hono<HonoEnv>();

statsRoute.use(orgContext);

statsRoute.get('/', zValidator('query', z.object({ spaceId: z.string().uuid().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();

  try {
    return c.json({ ...(await getOrgStats(db, orgId, spaceId)), trialPause: await getTrialPause(db, orgId) });
  } catch {
    return c.json({ error: 'Failed to load stats' }, 500);
  }
});
