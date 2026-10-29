/**
 * Inbound webhooks from third-party ticket systems.
 *
 * Linear / Jira: when a comment tagged [customer-reply] is added to an issue,
 * route it back to the partner's original channel as a reply.
 *
 * Required env vars:
 *   LINEAR_WEBHOOK_SECRET  — Linear webhook signing secret (Settings → API → Webhooks)
 *   JIRA_WEBHOOK_SECRET    — Jira webhook secret token
 *   INBOUND_WEBHOOK_SECRET — Bearer token for the generic /resolve endpoint
 */
import { Hono } from 'hono';
import { createHmac, timingSafeEqual } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { monitoredMessages } from '../db/index.js';
import { dispatchReply } from '../services/reply-dispatcher.js';
import type { HonoEnv } from '../hono-types.js';

export const inboundWebhooksRoute = new Hono<HonoEnv>();

// Verify HMAC-SHA256 signature. Returns false if secret not configured (warn-only in dev).
function verifyHmac(secret: string | undefined, sigHeader: string | undefined, body: string): boolean {
  if (!secret) return true; // no secret configured — skip (log warning in prod via caller)
  if (!sigHeader) return false;
  // Strip 'sha256=' prefix if present (Linear format)
  const incoming = sigHeader.startsWith('sha256=') ? sigHeader.slice(7) : sigHeader;
  const expected = createHmac('sha256', secret).update(body).digest('hex');
  try {
    return timingSafeEqual(Buffer.from(incoming, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

// Linear webhook — POST /api/inbound-webhooks/linear
// Receives issue comment events. Routes [customer-reply]-tagged comments to partner.
inboundWebhooksRoute.post('/linear', async c => {
  const rawBody = await c.req.text();
  const linearSecret = process.env['LINEAR_WEBHOOK_SECRET'];
  const sig = c.req.header('linear-signature') ?? c.req.header('x-hub-signature-256');
  if (linearSecret && !verifyHmac(linearSecret, sig, rawBody)) {
    return c.json({ error: 'Invalid signature' }, 401);
  }
  if (!linearSecret) {
    console.warn('[inbound-webhooks/linear] LINEAR_WEBHOOK_SECRET not set — signature verification skipped');
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  // Only handle IssueComment actions
  if (payload['type'] !== 'Comment' || payload['action'] !== 'create') {
    return c.json({ ok: true });
  }

  const data = payload['data'] as Record<string, unknown> | undefined;
  if (!data) return c.json({ ok: true });

  const body = String(data['body'] ?? '');

  // Only route comments explicitly tagged [customer-reply]
  if (!body.includes('[customer-reply]')) return c.json({ ok: true });

  // Strip the tag from the message sent to the partner
  const replyText = body.replace(/\[customer-reply\]\s*/g, '').trim();
  if (!replyText) return c.json({ ok: true });

  // Look up the conversation by the issue's ChannelOps metadata label
  // Linear issues created by ChannelOps include a label: channelops_conversation_id:{uuid}
  const labels = (data['labels'] as Array<Record<string, unknown>> | undefined) ?? [];
  const conversationLabel = labels.find(l => String(l['name'] ?? '').startsWith('channelops_conversation_id:'));
  if (!conversationLabel) return c.json({ ok: true });

  const conversationId = String(conversationLabel['name']).replace('channelops_conversation_id:', '').trim();
  if (!conversationId) return c.json({ ok: true });

  const db = getDb();
  const conversation = await db.query.monitoredMessages.findFirst({
    where: eq(monitoredMessages.id, conversationId),
  });
  if (!conversation) return c.json({ ok: true });

  try {
    await dispatchReply(db, conversationId, conversation.orgId, replyText);
  } catch (err) {
    console.error('[inbound-webhooks/linear] dispatch failed:', err);
  }

  return c.json({ ok: true });
});

// Jira webhook — POST /api/inbound-webhooks/jira
// Receives issue comment events. Routes [customer-reply]-tagged comments to partner.
inboundWebhooksRoute.post('/jira', async c => {
  const rawBody = await c.req.text();
  const jiraSecret = process.env['JIRA_WEBHOOK_SECRET'];
  const sig = c.req.header('x-hub-signature-256') ?? c.req.header('x-hub-signature');
  if (jiraSecret && !verifyHmac(jiraSecret, sig, rawBody)) {
    return c.json({ error: 'Invalid signature' }, 401);
  }
  if (!jiraSecret) {
    console.warn('[inbound-webhooks/jira] JIRA_WEBHOOK_SECRET not set — signature verification skipped');
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  // Jira webhook event type for comment creation
  const webhookEvent = String(payload['webhookEvent'] ?? '');
  if (webhookEvent !== 'comment_created' && webhookEvent !== 'jira:issue_updated') {
    return c.json({ ok: true });
  }

  const comment = payload['comment'] as Record<string, unknown> | undefined;
  if (!comment) return c.json({ ok: true });

  const body = String(comment['body'] ?? '');
  if (!body.includes('[customer-reply]')) return c.json({ ok: true });

  const replyText = body.replace(/\[customer-reply\]\s*/g, '').trim();
  if (!replyText) return c.json({ ok: true });

  // Jira issues created by ChannelOps include a custom field: channelops_conversation_id
  const issue = payload['issue'] as Record<string, unknown> | undefined;
  const fields = issue?.['fields'] as Record<string, unknown> | undefined;
  const conversationId = String(fields?.['customfield_channelops_conversation_id'] ?? '').trim();
  if (!conversationId) return c.json({ ok: true });

  const db = getDb();
  const conversation = await db.query.monitoredMessages.findFirst({
    where: eq(monitoredMessages.id, conversationId),
  });
  if (!conversation) return c.json({ ok: true });

  try {
    await dispatchReply(db, conversationId, conversation.orgId, replyText);
  } catch (err) {
    console.error('[inbound-webhooks/jira] dispatch failed:', err);
  }

  return c.json({ ok: true });
});

// Generic resolve endpoint — POST /api/inbound-webhooks/resolve
// Allows external systems to mark a conversation resolved via webhook.
// Requires Authorization: Bearer <INBOUND_WEBHOOK_SECRET> header.
inboundWebhooksRoute.post('/resolve', async c => {
  const secret = process.env['INBOUND_WEBHOOK_SECRET'];
  if (secret) {
    const auth = c.req.header('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    let valid = false;
    try {
      valid = token.length > 0 && timingSafeEqual(Buffer.from(token), Buffer.from(secret));
    } catch {
      valid = false;
    }
    if (!valid) return c.json({ error: 'Unauthorized' }, 401);
  } else {
    console.warn('[inbound-webhooks/resolve] INBOUND_WEBHOOK_SECRET not set — endpoint is unauthenticated');
  }

  let body: { conversationId?: string; orgId?: string };
  try {
    body = await c.req.json<typeof body>();
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  if (!body.conversationId || !body.orgId) {
    return c.json({ error: 'conversationId and orgId are required' }, 400);
  }

  const db = getDb();
  const existing = await db.query.monitoredMessages.findFirst({
    where: and(
      eq(monitoredMessages.id, body.conversationId),
      eq(monitoredMessages.orgId, body.orgId),
    ),
  });
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

  await db
    .update(monitoredMessages)
    .set({ status: 'resolved', resolvedAt: new Date() })
    .where(eq(monitoredMessages.id, body.conversationId));

  return c.json({ ok: true, status: 'resolved' });
});
