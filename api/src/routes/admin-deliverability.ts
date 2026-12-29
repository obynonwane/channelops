import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { deliverabilityOverview, setEmailPause } from '../services/email-deliverability.js';
import type { StaffActor } from '../services/staff-settings.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };
type AdminContext = Context<{ Variables: AdminVars }>;

export const deliverabilityRoute = new Hono<{ Variables: AdminVars }>();

const body = z.object({ reason: z.string().trim().min(1).max(500) });

const actorOf = (c: AdminContext): StaffActor => ({
  email: c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined,
  role: c.get('adminRole'),
});

deliverabilityRoute.get('/deliverability', async (c) => c.json(await deliverabilityOverview(getDb())));

async function change(c: AdminContext, pause: boolean, reason: string) {
  const orgId = z.string().uuid().safeParse(c.req.param('orgId'));
  const done = orgId.success && (await setEmailPause(getDb(), actorOf(c), { orgId: orgId.data, pause, reason }));
  return done ? c.json({ ok: true }) : c.json({ error: 'Organisation not found' }, 404);
}

deliverabilityRoute.post('/orgs/:orgId/email-pause', zValidator('json', body), (c) =>
  change(c, true, c.req.valid('json').reason),
);
deliverabilityRoute.post('/orgs/:orgId/email-resume', zValidator('json', body), (c) =>
  change(c, false, c.req.valid('json').reason),
);
