import { callerOf } from '../../lib/space-access.js';
import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { addWhatsAppNumber, updateWhatsAppAccess } from '../../services/whatsapp-connector.js';
import { handleWhatsAppWebhook } from '../../services/whatsapp-webhook.js';
import { getPlatformConnectionsByOrg } from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';
import { publicConnection } from '../../lib/public-connection.js';
import { disconnectHandler } from './disconnect.js';

export const whatsappRoute = new Hono<HonoEnv>();

const connectSchema = audienceRule(
  z.object({
    phoneNumberId: z.string().min(1),
    accessToken: z.string().min(1),
    phoneNumber: z.string().min(1),
    wabaId: z
      .string()
      .regex(/^\d{5,30}$/, 'The Business Account ID is a number. Copy it from Meta.')
      .optional(),
    appSecret: z.string().min(8).optional(),
    ...envAndAudienceFields,
  }),
);

// Connect a WhatsApp Business number.
whatsappRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { phoneNumberId, accessToken, phoneNumber, wabaId, appSecret, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();

  const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
  if (!add.ok) return c.json({ error: add.error }, add.status);

  try {
    const result = await addWhatsAppNumber(db, {
      orgId,
      phoneNumberId,
      accessToken,
      phoneNumber,
      wabaId,
      appSecret,
      ...add.placement,
      env,
    });
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'WhatsApp could not be connected.' }, 400);
  }
});

// List connected WhatsApp numbers.
whatsappRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'whatsapp');
  return c.json({ connections: connections.map(publicConnection) });
});

// ── Meta webhook verification (GET) ─────────────────────────────────────────
// Meta calls this when you save the webhook URL in the app dashboard.
whatsappRoute.get('/webhook', async (c) => {
  const mode = c.req.query('hub.mode');
  const token = c.req.query('hub.verify_token');
  const challenge = c.req.query('hub.challenge');

  const verifyToken = process.env['WHATSAPP_VERIFY_TOKEN'];
  if (!verifyToken) return c.text('WHATSAPP_VERIFY_TOKEN not configured', 500);

  if (mode === 'subscribe' && token === verifyToken) {
    return c.text(challenge ?? '', 200);
  }
  return c.text('Forbidden', 403);
});

// ── Meta webhook: messages, delivery statuses and template updates (POST) ────
whatsappRoute.post('/webhook', async (c) => {
  const rawBody = await c.req.text();
  const result = await handleWhatsAppWebhook(getDb(), rawBody, c.req.header('x-hub-signature-256') ?? '');
  return result.ok ? c.json({ ok: true }) : c.json({ error: result.error }, result.status);
});

const accessSchema = z
  .object({
    wabaId: z
      .string()
      .regex(/^\d{5,30}$/)
      .optional(),
    appSecret: z.string().min(8).optional(),
  })
  .refine((v) => v.wabaId || v.appSecret, 'Give the Business Account ID or the App Secret.');

whatsappRoute.patch(
  '/connections/:id',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', accessSchema),
  async (c) => {
    try {
      const outcome = await updateWhatsAppAccess(getDb(), {
        orgId: c.get('orgId'),
        connectionId: c.req.param('id'),
        ...c.req.valid('json'),
      });
      return outcome === 'updated' ? c.json({ ok: true }) : c.json({ error: 'WhatsApp connection not found' }, 404);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'WhatsApp could not be updated.' }, 400);
    }
  },
);

whatsappRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('whatsapp'));
