/**
 * POST /webhooks/resend — Resend email bounce/event webhook handler.
 * Registered without auth middleware — validated via signing secret if configured.
 */

import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getDb } from '../database.js';
import { channels, emailBounces, blockList } from '../db/index.js';

export const resendWebhookRoute = new Hono();

resendWebhookRoute.post('/resend', async (c) => {
  const signingSecret = process.env['RESEND_WEBHOOK_SECRET'];
  const rawBody = await c.req.text();

  // Signature verification when secret is configured
  if (signingSecret) {
    const svixId = c.req.header('svix-id') ?? '';
    const svixTimestamp = c.req.header('svix-timestamp') ?? '';
    const svixSignature = c.req.header('svix-signature') ?? '';

    if (!svixId || !svixTimestamp || !svixSignature) {
      return c.json({ error: 'Missing webhook signature headers' }, 401);
    }

    const toSign = `${svixId}.${svixTimestamp}.${rawBody}`;
    const expected = createHmac('sha256', signingSecret).update(toSign).digest('base64');
    const expectedHeader = `v1,${expected}`;

    // svix-signature may have multiple signatures separated by spaces
    const signatures = svixSignature.split(' ');
    const valid = signatures.some((sig) => {
      try {
        return timingSafeEqual(Buffer.from(sig), Buffer.from(expectedHeader));
      } catch {
        return false;
      }
    });

    if (!valid) {
      return c.json({ error: 'Invalid webhook signature' }, 401);
    }
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const type = payload['type'];
  if (type !== 'email.bounced') {
    // We only care about bounces; ack everything else
    return c.json({ ok: true });
  }

  const data = (payload['data'] ?? {}) as Record<string, unknown>;
  const toAddress = (data['to'] as string[] | undefined)?.[0] ?? (data['to'] as string | undefined) ?? '';
  const bounceData = data['bounce'] as Record<string, unknown> | undefined;
  const bounceType: string =
    (bounceData?.['type'] as string | undefined)?.toLowerCase() === 'permanent' ? 'hard' : 'soft';
  const bounceCode: string | undefined = bounceData?.['code'] as string | undefined;

  if (!toAddress) return c.json({ ok: true });

  const db = getDb();

  // Try to find a matching email channel by its externalId (to address)
  const channel = await db.query.channels.findFirst({
    where: eq(channels.externalId, toAddress),
    columns: { id: true, orgId: true },
  });

  const orgId = channel?.orgId ?? null;
  if (!orgId) {
    // No matching channel found — we can't attribute the bounce to an org
    return c.json({ ok: true });
  }

  await db.insert(emailBounces).values({
    orgId,
    ...(channel?.id && { channelId: channel.id }),
    email: toAddress,
    bounceType,
    ...(bounceCode && { bounceCode }),
    attemptCount: 1,
  });

  // Hard bounces go on the block list to prevent future sends
  if (bounceType === 'hard') {
    await db
      .insert(blockList)
      .values({
        orgId,
        identifier: toAddress,
        platform: 'email',
        reason: 'bounce',
      })
      .onConflictDoNothing();
  }

  return c.json({ ok: true });
});
