import { callerOf } from '../../lib/space-access.js';
import { Hono } from 'hono';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import crypto from 'node:crypto';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { addWhatsAppNumber } from '../../services/whatsapp-connector.js';
import {
  getPlatformConnectionsByOrg,
  listConnectionsForPlatformAcrossOrgs,
} from '../../repositories/platform-connections.js';
import { findChannelByExternalId } from '../../repositories/channels.js';
import { extendWhatsappSession, updateTemplateStatusByMetaIdAcrossOrgs } from '../../repositories/whatsapp.js';
import { ingestMessage } from '../../services/monitoring.js';
import { pauseTrial } from '../../lib/trial-pause.js';
import type { HonoEnv } from '../../hono-types.js';
import { publicConnection } from '../../lib/public-connection.js';
import { disconnectHandler } from './disconnect.js';

export const whatsappRoute = new Hono<HonoEnv>();

const connectSchema = audienceRule(
  z.object({
    phoneNumberId: z.string().min(1),
    accessToken: z.string().min(1),
    phoneNumber: z.string().min(1),
    ...envAndAudienceFields,
  }),
);

// Connect a WhatsApp Business number.
whatsappRoute.post('/connect', orgContext, requireConnectorAdmin, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { phoneNumberId, accessToken, phoneNumber, audiences, spaceId, env } = c.req.valid('json');
  const db = getDb();

  const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
  if (!add.ok) return c.json({ error: add.error }, add.status);

  try {
    const result = await addWhatsAppNumber(db, {
      orgId,
      phoneNumberId,
      accessToken,
      phoneNumber,
      ...add.placement,
      env,
    });
    // Pause trial while WhatsApp Business verification is pending
    await pauseTrial(db, orgId, 'whatsapp_approval_pending').catch(() => {});
    return c.json(result, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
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

// ── Meta webhook inbound messages (POST) ────────────────────────────────────
// Meta signs each delivery with X-Hub-Signature-256 using the App Secret.
whatsappRoute.post('/webhook', async (c) => {
  const appSecret = process.env['WHATSAPP_APP_SECRET'];
  const rawBody = await c.req.text();

  if (!appSecret) return c.json({ error: 'WhatsApp webhook is not configured' }, 503);
  const sig = c.req.header('x-hub-signature-256') ?? '';
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return c.json({ error: 'Invalid signature' }, 401);
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const db = getDb();

  const entries = payload['entry'] as Array<Record<string, unknown>> | undefined;
  if (!entries?.length) return c.json({ ok: true });

  for (const entry of entries) {
    const changes = entry['changes'] as Array<Record<string, unknown>> | undefined;
    if (!changes?.length) continue;

    for (const change of changes) {
      const field = String(change['field'] ?? '');
      const value = change['value'] as Record<string, unknown> | undefined;
      if (!value) continue;

      // ── Template status update ──────────────────────────────────────────────
      if (field === 'message_template_status_update') {
        const metaTemplateId = String(value['message_template_id'] ?? '');
        const event = String(value['event'] ?? '');
        const reason = value['reason'] as string | undefined;
        if (metaTemplateId) {
          const newStatus =
            event === 'APPROVED'
              ? 'APPROVED'
              : event === 'REJECTED'
                ? 'REJECTED'
                : event === 'PAUSED'
                  ? 'PAUSED'
                  : 'PENDING';
          await updateTemplateStatusByMetaIdAcrossOrgs(db, metaTemplateId, newStatus, reason);
        }
        continue;
      }

      const phoneNumberId = String(value['phone_number_id'] ?? '');
      const messages = value['messages'] as Array<Record<string, unknown>> | undefined;
      if (!messages?.length) continue;

      // Find the platformConnection by phoneNumberId in meta.
      const allConnections = await listConnectionsForPlatformAcrossOrgs(db, 'whatsapp');
      const conn = allConnections.find((c) => {
        const meta = c.meta as Record<string, string> | null;
        return meta?.['phoneNumberId'] === phoneNumberId;
      });
      if (!conn) continue;

      for (const msg of messages) {
        if (msg['type'] !== 'text') continue;
        const textObj = msg['text'] as Record<string, unknown> | undefined;
        const body = String(textObj?.['body'] ?? '');
        if (!body) continue;

        const from = String(msg['from'] ?? '');
        const msgId = String(msg['id'] ?? '');

        // Update WhatsApp session window: 24h from last inbound message
        const sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const channel = await findChannelByExternalId(db, conn.orgId, 'whatsapp', from);
        if (channel) await extendWhatsappSession(db, channel.id, sessionExpiry);
        await ingestMessage(db, {
          orgId: conn.orgId,
          platform: 'whatsapp',
          externalChannelId: from,
          externalMsgId: msgId,
          senderId: from,
          body,
        });
      }
    }
  }

  return c.json({ ok: true });
});

whatsappRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, disconnectHandler('whatsapp'));
