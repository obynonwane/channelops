import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { getEmergencyStop, activateEmergencyStop, deactivateEmergencyStop } from '../repositories/orgs.js';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const emergencyStopRoute = new Hono<HonoEnv>();

emergencyStopRoute.use(orgContext);

const STOP_MESSAGE = 'Only Org Owners and Org Admins can turn the emergency stop on or off.';

// GET /api/emergency-stop
emergencyStopRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await getEmergencyStop(db, orgId);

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
emergencyStopRoute.post('/activate', requireOrgAdmin(STOP_MESSAGE), zValidator('json', activateSchema), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  await activateEmergencyStop(db, orgId);

  return c.json({ active: true });
});

// POST /api/emergency-stop/deactivate
emergencyStopRoute.post('/deactivate', requireOrgAdmin(STOP_MESSAGE), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  await deactivateEmergencyStop(db, orgId);

  return c.json({ active: false });
});
