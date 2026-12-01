import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../../database.js';
import { platformConnections, blockList } from '../../db/index.js';
import { orgContext } from '../../middleware/org-context.js';
import { addSmsNumber } from '../../services/sms-connector.js';
import { getPlatformConnectionsByOrg } from '../../repositories/platform-connections.js';
import { ingestMessage } from '../../services/monitoring.js';
import type { HonoEnv } from '../../hono-types.js';
import { decryptSecret } from '../../lib/secrets.js';

export const smsRoute = new Hono<HonoEnv>();

const connectSchema = z.object({
  accountSid: z.string().min(1),
  authToken: z.string().min(1),
  fromNumber: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Must be E.164 format, e.g. +15005550006'),
});

smsRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'sms');
  return c.json({ connections });
});

smsRoute.post('/connect', orgContext, zValidator('json', connectSchema), async (c) => {
  const orgId = c.get('orgId');
  const { accountSid, authToken, fromNumber } = c.req.valid('json');
  const db = getDb();

  try {
    const { connectionId } = await addSmsNumber(db, { orgId, accountSid, authToken, fromNumber });
    return c.json({ connectionId }, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// Twilio posts form-encoded data here for inbound SMS.
// Signature is HMAC-SHA1 of (URL + sorted params) using the AuthToken.
smsRoute.post('/webhook', async (c) => {
  const db = getDb();
  const rawBody = await c.req.text();
  const twilioSig = c.req.header('x-twilio-signature') ?? '';

  const params = new URLSearchParams(rawBody);
  const msgBody = params.get('Body') ?? '';
  const from = params.get('From') ?? '';
  const to = params.get('To') ?? '';
  const msgSid = params.get('MessageSid') ?? '';

  if (msgBody && from && to) {
    const allSmsConnections = await db.query.platformConnections.findMany({
      where: eq(platformConnections.platform, 'sms'),
    });

    const match = allSmsConnections.find((conn) => {
      const meta = conn.meta as Record<string, string> | null;
      return meta?.['fromNumber'] === to;
    });

    if (match) {
      // Verify Twilio signature using this connection's AuthToken
      const smsMeta = match.meta as Record<string, string> | null;
      if (smsMeta?.['token'] && twilioSig) {
        try {
          const authToken = decryptSecret(smsMeta['token']);
          const webhookUrl = (process.env['APP_URL'] ?? '') + '/api/connectors/sms/webhook';
          const sortedParams = [...params.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => k + v)
            .join('');
          const expected = crypto
            .createHmac('sha1', authToken)
            .update(webhookUrl + sortedParams)
            .digest('base64');
          const sigBuf = Buffer.from(twilioSig);
          const expBuf = Buffer.from(expected);
          if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            c.header('Content-Type', 'text/xml');
            return c.body('<Response></Response>');
          }
        } catch {
          // Decryption failed — skip
          c.header('Content-Type', 'text/xml');
          return c.body('<Response></Response>');
        }
      }

      // STOP reply detection — add sender to block list
      const stopWords = /^\s*(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT)\s*$/i;
      if (stopWords.test(msgBody)) {
        await db
          .insert(blockList)
          .values({ orgId: match.orgId, identifier: from, platform: 'sms', reason: 'stop' })
          .onConflictDoNothing();
      } else {
        await ingestMessage(db, {
          orgId: match.orgId,
          platform: 'sms',
          externalChannelId: from,
          externalMsgId: msgSid,
          senderName: from,
          body: msgBody,
        });
      }
    }
  }

  // Twilio requires a TwiML response
  c.header('Content-Type', 'text/xml');
  return c.body('<Response></Response>');
});
