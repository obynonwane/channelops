import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { getLimitSettings, removeOrgLimit, setOrgLimit, updateLimitSettings } from '../services/email-limits.js';
import type { StaffActor } from '../services/staff-settings.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };
type AdminContext = Context<{ Variables: AdminVars }>;

export const deliverabilitySettingsRoute = new Hono<{ Variables: AdminVars }>();

const reason = z.string().trim().min(1).max(500);
const percentage = z.number().gt(0).max(100);
const wholeNumber = z.number().int().min(1).max(1_000_000_000);

const settingsSchema = z
  .object({
    startPerDay: wholeNumber.optional(),
    growthFactor: z.number().min(1).max(10).optional(),
    maxPerDay: wholeNumber.optional(),
    softBounceCount: z.number().int().min(1).max(20).optional(),
    softBounceDays: z.number().int().min(1).max(90).optional(),
    warnBounceRate: percentage.optional(),
    warnComplaintRate: percentage.optional(),
    pauseBounceRate: percentage.optional(),
    pauseComplaintRate: percentage.optional(),
    minSends: wholeNumber.optional(),
    autoPause: z.boolean().optional(),
    recipients: z.array(z.string().trim().email()).max(20).optional(),
    reason,
  })
  .refine((v) => Object.keys(v).length > 1, { message: 'Nothing to change' });

const orgLimitSchema = z.object({ perDay: wholeNumber, reason });
const orgLimitRemoveSchema = z.object({ reason });

const actorOf = (c: AdminContext): StaffActor => ({
  email: c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined,
  role: c.get('adminRole'),
});

deliverabilitySettingsRoute.use('/deliverability-settings/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to change email sending limits' }, 403);
  }
  await next();
  return undefined;
});

deliverabilitySettingsRoute.get('/deliverability-settings', async (c) => c.json(await getLimitSettings(getDb())));

deliverabilitySettingsRoute.put('/deliverability-settings', zValidator('json', settingsSchema), async (c) => {
  await updateLimitSettings(getDb(), actorOf(c), c.req.valid('json'));
  return c.json({ ok: true });
});

deliverabilitySettingsRoute.put(
  '/deliverability-settings/orgs/:orgId',
  zValidator('json', orgLimitSchema),
  async (c) => {
    const orgId = z.string().uuid().safeParse(c.req.param('orgId'));
    if (!orgId.success) return c.json({ error: 'Organisation not found' }, 404);
    const saved = await setOrgLimit(getDb(), actorOf(c), { orgId: orgId.data, ...c.req.valid('json') });
    return saved ? c.json({ ok: true }) : c.json({ error: 'Organisation not found' }, 404);
  },
);

deliverabilitySettingsRoute.delete(
  '/deliverability-settings/orgs/:orgId',
  zValidator('json', orgLimitRemoveSchema),
  async (c) => {
    const orgId = z.string().uuid().safeParse(c.req.param('orgId'));
    if (!orgId.success) return c.json({ error: 'Organisation not found' }, 404);
    const removed = await removeOrgLimit(getDb(), actorOf(c), { orgId: orgId.data, ...c.req.valid('json') });
    return removed ? c.json({ ok: true }) : c.json({ error: 'That organisation has no limit of its own' }, 404);
  },
);
