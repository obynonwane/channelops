import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc, lt, isNull, or } from 'drizzle-orm';
import Anthropic from '@anthropic-ai/sdk';
import { getDb } from '../database.js';
import { monitoredMessages, channels, users, orgs } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { dispatchReply } from '../services/reply-dispatcher.js';
import type { HonoEnv } from '../hono-types.js';

function getAnthropicClient(): Anthropic {
  if (!process.env['ANTHROPIC_API_KEY']) {
    throw new Error('ANTHROPIC_API_KEY not configured');
  }
  return new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });
}

export const conversationsRoute = new Hono<HonoEnv>();

conversationsRoute.use(orgContext);

const patchSchema = z.object({
  status: z.enum(['open', 'resolved', 'snoozed']).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  priority: z.enum(['urgent', 'normal', 'low']).optional(),
});

const replySchema = z.object({
  message: z.string().min(1).max(4000),
});

conversationsRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const { status, type, held } = c.req.query() as { status?: string; type?: string; held?: string };
  const db = getDb();

  try {
    const isHeld = held === '1' || held === 'true';
    const rows = await db
      .select({
        id: monitoredMessages.id,
        channelId: monitoredMessages.channelId,
        channelName: channels.name,
        channelPlatform: channels.platform,
        senderId: monitoredMessages.senderId,
        senderName: monitoredMessages.senderName,
        body: monitoredMessages.body,
        classification: monitoredMessages.classification,
        confidence: monitoredMessages.confidence,
        status: monitoredMessages.status,
        priority: monitoredMessages.priority,
        assigneeId: monitoredMessages.assigneeId,
        assigneeName: users.name,
        receivedAt: monitoredMessages.receivedAt,
        resolvedAt: monitoredMessages.resolvedAt,
      })
      .from(monitoredMessages)
      .leftJoin(channels, eq(channels.id, monitoredMessages.channelId))
      .leftJoin(users, eq(users.id, monitoredMessages.assigneeId))
      .where(
        and(
          eq(monitoredMessages.orgId, orgId),
          // Held queue: confidence < 50 OR classification null (pending manual review)
          ...(isHeld
            ? [or(lt(monitoredMessages.confidence, 50), isNull(monitoredMessages.classification))]
            : [
                ...(status && status !== 'all' ? [eq(monitoredMessages.status, status)] : []),
                ...(type && type !== 'all' ? [eq(monitoredMessages.classification, type)] : []),
              ]),
        ),
      )
      .orderBy(desc(monitoredMessages.receivedAt))
      .limit(100);

    return c.json({ conversations: rows, meta: { status: status ?? 'all', type: type ?? 'all', held: isHeld } });
  } catch {
    return c.json({ error: 'Failed to load conversations' }, 500);
  }
});

conversationsRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const row = await db.query.monitoredMessages.findFirst({
      where: and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)),
    });

    if (!row) return c.json({ error: 'Conversation not found' }, 404);
    return c.json({ conversation: row });
  } catch {
    return c.json({ error: 'Failed to load conversation' }, 500);
  }
});

conversationsRoute.patch('/:id', zValidator('json', patchSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.monitoredMessages.findFirst({
    where: and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

  const [updated] = await db
    .update(monitoredMessages)
    .set({
      ...(body.status !== undefined && {
        status: body.status,
        resolvedAt: body.status === 'resolved' ? new Date() : existing.resolvedAt,
      }),
      ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId }),
      ...(body.priority !== undefined && { priority: body.priority }),
    })
    .where(and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)))
    .returning();

  return c.json({ conversation: updated });
});

conversationsRoute.post('/:id/reply', zValidator('json', replySchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const { message } = c.req.valid('json');
  const db = getDb();

  try {
    const result = await dispatchReply(db, id, orgId, message);
    return c.json({ sent: result.sent, platform: result.platform });
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

const reclassifySchema = z.object({
  classification: z.enum(['question', 'incident', 'status', 'ack', 'noise']),
  reason: z.string().optional(),
});

conversationsRoute.post('/:id/reclassify', zValidator('json', reclassifySchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const { classification, reason } = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.monitoredMessages.findFirst({
    where: and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

  const [updated] = await db
    .update(monitoredMessages)
    .set({
      classification,
      reclassifiedBy: userId,
      reclassifiedAt: new Date(),
      status: classification === 'noise' ? 'ignored' : existing.status === 'ignored' ? 'pending' : existing.status,
    })
    .where(and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)))
    .returning();

  return c.json({ conversation: updated });
});

const internalNoteSchema = z.object({
  note: z.string().min(1).max(4000),
});

conversationsRoute.post('/:id/internal-note', zValidator('json', internalNoteSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const { note } = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.monitoredMessages.findFirst({
    where: and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

  const currentNotes =
    (existing.internalNotes as Array<{ userId: string; note: string; createdAt: string }> | null) ?? [];
  const newNote = { userId, note, createdAt: new Date().toISOString() };

  const [updated] = await db
    .update(monitoredMessages)
    .set({ internalNotes: [...currentNotes, newNote] })
    .where(and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)))
    .returning();

  return c.json({ conversation: updated, note: newNote });
});

// ── AI-suggested reply draft ──────────────────────────────────────────────────
conversationsRoute.post('/:id/suggest-reply', async (c) => {
  if (!process.env['ANTHROPIC_API_KEY']) {
    return c.json({ error: 'AI reply suggestions require ANTHROPIC_API_KEY — contact your administrator.' }, 503);
  }
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const conversation = await db.query.monitoredMessages.findFirst({
      where: and(eq(monitoredMessages.id, id), eq(monitoredMessages.orgId, orgId)),
    });
    if (!conversation) return c.json({ error: 'Conversation not found' }, 404);

    const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
    const orgName = org?.name ?? 'ChannelOps';

    // Build context from available message data
    const contextParts: string[] = [];
    if (conversation.senderName) contextParts.push(`From: ${conversation.senderName}`);
    if (conversation.classification) contextParts.push(`Topic classification: ${conversation.classification}`);
    if (conversation.priority !== 'normal') contextParts.push(`Priority: ${conversation.priority}`);
    const notes = conversation.internalNotes ?? [];
    if (notes.length > 0) {
      contextParts.push(`Internal notes: ${notes.map((n) => n.note).join('; ')}`);
    }
    const context = contextParts.length > 0 ? contextParts.join('\n') + '\n\n' : '';

    const client = getAnthropicClient();
    const response = await client.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 300,
      messages: [
        {
          role: 'user',
          content: `You are a helpful assistant drafting a reply on behalf of the ${orgName} operations team. Keep replies brief, professional, and under 150 words.\n\n${context}Partner message:\n${conversation.body}\n\nDraft a concise, helpful reply:`,
        },
      ],
    });

    const draft = response.content[0]?.type === 'text' ? response.content[0].text.trim() : '';
    return c.json({ draft });
  } catch (err) {
    if (err instanceof Error && err.message.includes('ANTHROPIC_API_KEY')) {
      return c.json({ error: 'AI unavailable — write your reply manually.' }, 503);
    }
    console.error('[suggest-reply]', err);
    return c.json({ error: 'AI unavailable — write your reply manually.' }, 502);
  }
});
