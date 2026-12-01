import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  activateBrandedReach,
  deactivateBrandedReach,
  getBrandedReach,
  updateBrandedReach,
} from '../repositories/branded-reach.js';
import type { BrandedReachChanges } from '../repositories/branded-reach.js';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const brandedReachRoute = new Hono<HonoEnv>();

brandedReachRoute.use(orgContext);

// GET /api/settings/branded-reach
brandedReachRoute.get('/', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const row = await getBrandedReach(db, orgId);
  if (!row) return c.json({ isActive: false, hasSubscription: false });
  return c.json({ ...row, hasSubscription: true });
});

// POST /api/settings/branded-reach/activate
brandedReachRoute.post('/activate', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  await activateBrandedReach(db, orgId);
  return c.json({ ok: true });
});

// POST /api/settings/branded-reach/deactivate
brandedReachRoute.post('/deactivate', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  await deactivateBrandedReach(db, orgId);
  return c.json({ ok: true });
});

// PATCH /api/settings/branded-reach
const updateSchema = z.object({
  showBrandInEmail: z.boolean().optional(),
  showLogoInEmail: z.boolean().optional(),
  customEmailFooter: z.string().max(500).nullable().optional(),
  alphaSenderId: z
    .string()
    .max(11)
    .regex(/^[A-Za-z0-9]+$/, 'Only letters and digits, max 11 characters')
    .nullable()
    .optional(),
  telegramBotUsername: z.string().max(32).nullable().optional(),
  dedicatedWhatsappNumber: z.string().max(20).nullable().optional(),
  dedicatedSmsNumber: z.string().max(20).nullable().optional(),
});

brandedReachRoute.patch('/', zValidator('json', updateSchema), async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const body = c.req.valid('json');

  const existing = await getBrandedReach(db, orgId);
  if (!existing || !existing.isActive) {
    return c.json({ error: 'Branded Reach add-on is not active' }, 403);
  }

  const updates: BrandedReachChanges = {};
  if (body.showBrandInEmail !== undefined) updates.showBrandInEmail = body.showBrandInEmail;
  if (body.showLogoInEmail !== undefined) updates.showLogoInEmail = body.showLogoInEmail;
  if ('customEmailFooter' in body) updates.customEmailFooter = body.customEmailFooter ?? null;
  if ('alphaSenderId' in body) {
    updates.alphaSenderId = body.alphaSenderId ?? null;
    if (body.alphaSenderId !== existing.alphaSenderId) {
      updates.alphaSenderApproved = false;
    }
  }
  if ('telegramBotUsername' in body) updates.telegramBotUsername = body.telegramBotUsername ?? null;
  if ('dedicatedWhatsappNumber' in body) updates.dedicatedWhatsappNumber = body.dedicatedWhatsappNumber ?? null;
  if ('dedicatedSmsNumber' in body) updates.dedicatedSmsNumber = body.dedicatedSmsNumber ?? null;

  await updateBrandedReach(db, orgId, updates);
  return c.json({ ok: true });
});

// POST /api/settings/branded-reach/alpha-sender/submit
brandedReachRoute.post(
  '/alpha-sender/submit',
  zValidator(
    'json',
    z.object({
      senderId: z
        .string()
        .min(2)
        .max(11)
        .regex(/^[A-Za-z0-9]+$/, 'Only letters and digits, max 11 characters'),
    }),
  ),
  async (c) => {
    const db = getDb();
    const orgId = c.get('orgId');

    const existing = await getBrandedReach(db, orgId);
    if (!existing || !existing.isActive) {
      return c.json({ error: 'Branded Reach add-on is not active' }, 403);
    }

    const { senderId } = c.req.valid('json');

    // In production this would call Twilio to register the alphanumeric sender ID.
    // We mark it approved immediately — non-US markets activate without Twilio review.
    await updateBrandedReach(db, orgId, { alphaSenderId: senderId, alphaSenderApproved: true });
    return c.json({
      ok: true,
      note: 'Alphanumeric sender IDs are not supported in the US. They are approved for UK, EU, and most international markets.',
    });
  },
);
