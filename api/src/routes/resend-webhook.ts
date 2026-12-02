/**
 * POST /webhooks/resend — Resend email bounce/event webhook handler.
 * Registered without auth middleware — validated with the signing secret; refused (503) while RESEND_WEBHOOK_SECRET is unset.
 */

import { Hono } from 'hono';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getDb } from '../database.js';
import { listEmailChannelsByAddressAcrossOrgs } from '../repositories/channels.js';
import { soleOwner } from '../lib/sole-owner.js';
import { addBlockedIdentifier } from '../repositories/block-list.js';
import { recordEmailBounce } from '../repositories/email-bounces.js';

export const resendWebhookRoute = new Hono();

resendWebhookRoute.post('/resend', async (c) => {
  const signingSecret = process.env['RESEND_WEBHOOK_SECRET'];
  const rawBody = await c.req.text();

  if (!signingSecret) return c.json({ error: 'Resend webhook is not configured' }, 503);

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
  const valid = svixSignature.split(' ').some((sig) => {
    try {
      return timingSafeEqual(Buffer.from(sig), Buffer.from(expectedHeader));
    } catch {
      return false;
    }
  });
  if (!valid) return c.json({ error: 'Invalid webhook signature' }, 401);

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

  // A bounce names only the address: attribute it only when exactly one organisation has an email channel for it.
  const channel = soleOwner(await listEmailChannelsByAddressAcrossOrgs(db, toAddress));

  const orgId = channel?.orgId ?? null;
  if (!orgId) {
    // No matching channel found — we can't attribute the bounce to an org
    return c.json({ ok: true });
  }

  await recordEmailBounce(db, {
    orgId,
    ...(channel?.id && { channelId: channel.id }),
    email: toAddress,
    bounceType,
    ...(bounceCode && { bounceCode }),
  });

  // Hard bounces go on the block list to prevent future sends
  if (bounceType === 'hard') {
    await addBlockedIdentifier(db, orgId, { identifier: toAddress, platform: 'email', reason: 'bounce' });
  }

  return c.json({ ok: true });
});
