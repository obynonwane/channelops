import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const emergencyStopRoute = new Hono<HonoEnv>();

emergencyStopRoute.use(orgContext);

// GET /api/emergency-stop
emergencyStopRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { emergencyStopActive: true, emergencyStopAt: true },
  });

  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  return c.json({
    active: org.emergencyStopActive,
    activatedAt: org.emergencyStopAt,
  });
});

const activateSchema = z.object({
  reason: z.string().max(500).optional(),
});

// POST /api/emergency-stop/activate
emergencyStopRoute.post('/activate', zValidator('json', activateSchema), async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  await db
    .update(orgs)
    .set({ emergencyStopActive: true, emergencyStopAt: new Date() })
    .where(eq(orgs.id, orgId));

  return c.json({ active: true });
});

// POST /api/emergency-stop/deactivate
emergencyStopRoute.post('/deactivate', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  await db
    .update(orgs)
    .set({ emergencyStopActive: false })
    .where(eq(orgs.id, orgId));

  return c.json({ active: false });
});
