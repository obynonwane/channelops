import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { notificationPreferences } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const notificationPreferencesRoute = new Hono<HonoEnv>();

notificationPreferencesRoute.use(orgContext);

const VALID_EVENTS = [
  'send_succeeded',
  'send_failed',
  'channel_disconnected',
  'approval_pending',
  'approval_approved',
  'approval_rejected',
  'reminder_deadline',
  'channel_quota_80',
  'trial_expiring',
  'whatsapp_template_approved',
  'email_bounce',
] as const;

const updateSchema = z.object({
  emailOn: z.array(z.enum(VALID_EVENTS)).optional(),
  slackOn: z.array(z.enum(VALID_EVENTS)).optional(),
});

notificationPreferencesRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();

  const prefs = await db.query.notificationPreferences.findFirst({
    where: and(
      eq(notificationPreferences.userId, userId),
      eq(notificationPreferences.orgId, orgId),
    ),
  });

  return c.json({
    preferences: prefs ?? {
      emailOn: ['send_failed', 'channel_disconnected'],
      slackOn: [],
    },
    validEvents: VALID_EVENTS,
  });
});

notificationPreferencesRoute.patch('/', zValidator('json', updateSchema), async c => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.notificationPreferences.findFirst({
    where: and(
      eq(notificationPreferences.userId, userId),
      eq(notificationPreferences.orgId, orgId),
    ),
  });

  if (existing) {
    const [updated] = await db
      .update(notificationPreferences)
      .set({
        ...(body.emailOn !== undefined && { emailOn: body.emailOn }),
        ...(body.slackOn !== undefined && { slackOn: body.slackOn }),
        updatedAt: new Date(),
      })
      .where(and(
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.orgId, orgId),
      ))
      .returning();
    return c.json({ preferences: updated });
  }

  const [created] = await db.insert(notificationPreferences).values({
    userId,
    orgId,
    emailOn: body.emailOn ?? ['send_failed', 'channel_disconnected'],
    slackOn: body.slackOn ?? [],
  }).returning();

  return c.json({ preferences: created });
});
