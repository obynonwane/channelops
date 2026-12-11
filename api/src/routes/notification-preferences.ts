import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  createNotificationPreferences,
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../repositories/notification-preferences.js';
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
  'credit_request',
] as const;

const updateSchema = z.object({
  emailOn: z.array(z.enum(VALID_EVENTS)).optional(),
  slackOn: z.array(z.enum(VALID_EVENTS)).optional(),
});

notificationPreferencesRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const db = getDb();

  const prefs = await getNotificationPreferences(db, orgId, userId);

  return c.json({
    preferences: prefs ?? {
      emailOn: ['send_failed', 'channel_disconnected', 'credit_request'],
      slackOn: [],
    },
    validEvents: VALID_EVENTS,
  });
});

notificationPreferencesRoute.patch('/', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await getNotificationPreferences(db, orgId, userId);

  if (existing) {
    const updated = await updateNotificationPreferences(db, orgId, userId, {
      ...(body.emailOn !== undefined && { emailOn: body.emailOn }),
      ...(body.slackOn !== undefined && { slackOn: body.slackOn }),
    });
    return c.json({ preferences: updated });
  }

  const created = await createNotificationPreferences(db, orgId, userId, {
    emailOn: body.emailOn ?? ['send_failed', 'channel_disconnected', 'credit_request'],
    slackOn: body.slackOn ?? [],
  });

  return c.json({ preferences: created });
});
