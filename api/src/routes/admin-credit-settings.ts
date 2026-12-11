import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { CREDIT_TYPES } from '../lib/credit-types.js';
import { getCreditSettings } from '../services/pricing.js';
import {
  changePack,
  createPack,
  giftCredits,
  removeRate,
  setOrgOverride,
  setRate,
  updateAllowance,
  updateBillingSettings,
  type StaffActor,
} from '../services/staff-settings.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };
type AdminContext = Context<{ Variables: AdminVars }>;

export const creditSettingsRoute = new Hono<{ Variables: AdminVars }>();

const MAX_OVERRIDE_ALLOWANCE = 1_000_000;
const MAX_OVERRIDE_DAYS = 800;
const uuid = z.string().uuid();

const reason = z.string().trim().min(1).max(500);
const creditType = z.enum(CREDIT_TYPES);
const wholeNumber = z.number().int().min(0).max(1_000_000_000);
const positiveWhole = z.number().int().min(1).max(1_000_000_000);

const billingSchema = z
  .object({
    seatPriceCents: positiveWhole.optional(),
    annualDiscountMonths: z.number().int().min(0).max(11).optional(),
    paymentGraceDays: z.number().int().min(0).max(365).optional(),
    paymentRetryDays: z
      .array(z.number().int().min(1).max(365))
      .min(1)
      .max(8)
      .refine((days) => days.every((d, i) => i === 0 || d > days[i - 1]!), { message: 'Days must go up' })
      .optional(),
    alertLevels: z.array(z.number().int().min(1).max(100)).min(1).max(5).optional(),
    creditsEnforced: z.boolean().optional(),
    reason,
  })
  .refine((v) => Object.keys(v).length > 1, { message: 'Nothing to change' });

const allowanceSchema = z.object({ allowancePerSeat: wholeNumber, reason });

const rateKeySchema = z.object({
  creditType,
  country: z.string().trim().min(2).max(2).toUpperCase(),
  category: z.string().trim().min(1).max(40),
});
const rateSchema = rateKeySchema.extend({ creditsPerSend: positiveWhole, reason });
const rateRemoveSchema = rateKeySchema.extend({ reason });

const packSchema = z.object({
  creditType,
  name: z.string().trim().min(1).max(80),
  credits: positiveWhole,
  priceCents: positiveWhole,
  reason,
});
const packChangeSchema = packSchema.extend({ active: z.boolean() });

const overrideSchema = z.object({
  allowancePerSeat: z.number().int().min(0).max(MAX_OVERRIDE_ALLOWANCE),
  expiresAt: z.coerce
    .date()
    .refine((d) => d.getTime() > Date.now(), { message: 'The end date must be in the future' })
    .refine((d) => d.getTime() < Date.now() + MAX_OVERRIDE_DAYS * 86_400_000, {
      message: 'The end date is too far away',
    }),
  reason,
});

const giftSchema = z.object({ creditType, amount: positiveWhole, reason });

const actorOf = (c: AdminContext): StaffActor => ({
  email: c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined,
  role: c.get('adminRole'),
});

const superAdminOnly = async (c: AdminContext, next: () => Promise<void>) => {
  if (c.req.method !== 'GET' && c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to change credit settings' }, 403);
  }
  await next();
  return undefined;
};

creditSettingsRoute.use('/credit-settings/*', superAdminOnly);
creditSettingsRoute.use('/orgs/:orgId/credit-overrides/*', superAdminOnly);
creditSettingsRoute.use('/orgs/:orgId/credit-gifts', superAdminOnly);

creditSettingsRoute.get('/credit-settings', async (c) => c.json(await getCreditSettings(getDb())));

creditSettingsRoute.put('/credit-settings/billing', zValidator('json', billingSchema), async (c) => {
  await updateBillingSettings(getDb(), actorOf(c), c.req.valid('json'));
  return c.json({ ok: true });
});

creditSettingsRoute.put('/credit-settings/types/:type', zValidator('json', allowanceSchema), async (c) => {
  const type = creditType.safeParse(c.req.param('type'));
  if (!type.success) return c.json({ error: 'Unknown credit type' }, 400);
  await updateAllowance(getDb(), actorOf(c), { creditType: type.data, ...c.req.valid('json') });
  return c.json({ ok: true });
});

creditSettingsRoute.put('/credit-settings/rates', zValidator('json', rateSchema), async (c) => {
  await setRate(getDb(), actorOf(c), c.req.valid('json'));
  return c.json({ ok: true });
});

creditSettingsRoute.delete('/credit-settings/rates', zValidator('json', rateRemoveSchema), async (c) => {
  const removed = await removeRate(getDb(), actorOf(c), c.req.valid('json'));
  return removed ? c.json({ ok: true }) : c.json({ error: 'That rate does not exist' }, 404);
});

creditSettingsRoute.post('/credit-settings/packs', zValidator('json', packSchema), async (c) => {
  const pack = await createPack(getDb(), actorOf(c), c.req.valid('json'));
  return c.json({ pack }, 201);
});

creditSettingsRoute.put('/credit-settings/packs/:id', zValidator('json', packChangeSchema), async (c) => {
  if (!uuid.safeParse(c.req.param('id')).success) return c.json({ error: 'Pack not found' }, 404);
  const pack = await changePack(getDb(), actorOf(c), c.req.param('id'), c.req.valid('json'));
  return pack ? c.json({ pack }) : c.json({ error: 'Pack not found' }, 404);
});

creditSettingsRoute.put('/orgs/:orgId/credit-overrides/:type', zValidator('json', overrideSchema), async (c) => {
  const type = creditType.safeParse(c.req.param('type'));
  if (!type.success) return c.json({ error: 'Unknown credit type' }, 400);
  if (!uuid.safeParse(c.req.param('orgId')).success) return c.json({ error: 'Organisation not found' }, 404);
  const done = await setOrgOverride(getDb(), actorOf(c), {
    orgId: c.req.param('orgId'),
    creditType: type.data,
    ...c.req.valid('json'),
  });
  return done ? c.json({ ok: true }) : c.json({ error: 'Organisation not found' }, 404);
});

creditSettingsRoute.post('/orgs/:orgId/credit-gifts', zValidator('json', giftSchema), async (c) => {
  if (!uuid.safeParse(c.req.param('orgId')).success) return c.json({ error: 'Organisation not found' }, 404);
  const done = await giftCredits(getDb(), actorOf(c), { orgId: c.req.param('orgId'), ...c.req.valid('json') });
  return done ? c.json({ ok: true }, 201) : c.json({ error: 'Organisation not found' }, 404);
});
