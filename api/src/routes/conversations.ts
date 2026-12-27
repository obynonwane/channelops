import { AiCreditsError, withAiCredits } from '../services/ai-credits.js';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';
import { getDb } from '../database.js';
import { appendInternalNote, getConversation, updateConversation } from '../repositories/conversations.js';
import { getOrg } from '../repositories/orgs.js';
import { orgContext } from '../middleware/org-context.js';
import { dispatchReply } from '../services/reply-dispatcher.js';
import { assertCanSend, sendFailure } from '../services/can-send.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { conversationsPage } from '../services/conversation-list.js';
import { callerOf, resolveSpaceScope } from '../lib/space-access.js';
import { conversationFor } from '../services/conversation-access.js';
import { downloadReplyAttachment, emailReplyOf } from '../services/inbound-email/reply-view.js';
import type { HonoEnv } from '../hono-types.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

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

const listQuery = pageQuery.extend({
  status: z.string().max(40).optional(),
  type: z.string().max(40).optional(),
  held: z.string().max(10).optional(),
  spaceId: z.string().optional(),
});

conversationsRoute.get('/', zValidator('query', listQuery), async (c) => {
  const orgId = c.get('orgId');
  const { status, type, held, spaceId, limit, cursor } = c.req.valid('query');
  const db = getDb();

  try {
    const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const isHeld = held === '1' || held === 'true';
    const page = await conversationsPage(db, orgId, { status, type, held: isHeld, scope }, { limit, cursor });
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);

    return c.json({ ...page, meta: { status: status ?? 'all', type: type ?? 'all', held: isHeld } });
  } catch {
    return c.json({ error: 'Failed to load conversations' }, 500);
  }
});

conversationsRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const access = await conversationFor(db, callerOf(c), id, false);
    if (!access.ok) return c.json({ error: access.error }, access.status);
    return c.json({
      conversation: access.conversation,
      emailReply: await emailReplyOf(db, orgId, id).catch(() => null),
    });
  } catch {
    return c.json({ error: 'Failed to load conversation' }, 500);
  }
});

conversationsRoute.get('/:id/attachments/:attachmentId', async (c) => {
  const access = await conversationFor(getDb(), callerOf(c), c.req.param('id'), false);
  if (!access.ok) return c.json({ error: access.error }, access.status);
  const file = await downloadReplyAttachment(
    getDb(),
    c.get('orgId'),
    c.req.param('id'),
    c.req.param('attachmentId'),
  ).catch(() => 'unreachable' as const);
  if (file === 'unreachable')
    return c.json({ error: 'The file could not be loaded right now. Try again in a moment.' }, 502);
  if (!file) return c.json({ error: 'Attachment not found' }, 404);
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
});

conversationsRoute.patch('/:id', zValidator('json', patchSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const access = await conversationFor(db, callerOf(c), id, true);
  if (!access.ok) return c.json({ error: access.error }, access.status);
  const existing = access.conversation;

  const updated = await updateConversation(db, orgId, id, {
    ...(body.status !== undefined && {
      status: body.status,
      resolvedAt: body.status === 'resolved' ? new Date() : existing.resolvedAt,
    }),
    ...(body.assigneeId !== undefined && { assigneeId: body.assigneeId }),
    ...(body.priority !== undefined && { priority: body.priority }),
  });

  return c.json({ conversation: updated });
});

conversationsRoute.post('/:id/reply', zValidator('json', replySchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const { message } = c.req.valid('json');
  const db = getDb();

  try {
    await assertCanSend(db, orgId);
    const access = await conversationFor(db, callerOf(c), id, true);
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const result = await dispatchReply(db, id, orgId, message);
    return c.json({ sent: result.sent, platform: result.platform });
  } catch (err) {
    const failure = sendFailure(err);
    return c.json(failure.body, failure.status);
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

  const access = await conversationFor(db, callerOf(c), id, true);
  if (!access.ok) return c.json({ error: access.error }, access.status);
  const existing = access.conversation;

  const updated = await updateConversation(db, orgId, id, {
    classification,
    reclassifiedBy: userId,
    reclassifiedAt: new Date(),
    status: classification === 'noise' ? 'ignored' : existing.status === 'ignored' ? 'pending' : existing.status,
  });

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

  const access = await conversationFor(db, callerOf(c), id, true);
  if (!access.ok) return c.json({ error: access.error }, access.status);

  const newNote = { userId, note, createdAt: new Date().toISOString() };
  const updated = await appendInternalNote(db, orgId, id, newNote);
  if (!updated) return c.json({ error: 'Not found' }, 404);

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
    const access = await conversationFor(db, callerOf(c), id, true);
    if (!access.ok) return c.json({ error: access.error }, access.status);
    const conversation = access.conversation;

    const org = await getOrg(db, orgId);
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
    const response = await withAiCredits(db, { orgId, userId: c.get('userId') }, 'replyDraft', () =>
      client.messages.create({
        model: aiModel('replyDraft'),
        max_tokens: aiMaxTokens('replyDraft'),
        messages: [
          {
            role: 'user',
            content: `You are a helpful assistant drafting a reply on behalf of the ${orgName} operations team. Keep replies brief, professional, and under 150 words.\n\n${context}Partner message:\n${conversation.body}\n\nDraft a concise, helpful reply:`,
          },
        ],
      }),
    );

    const draft = response.content[0]?.type === 'text' ? response.content[0].text.trim() : '';
    return c.json({ draft });
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
    if (err instanceof Error && err.message.includes('ANTHROPIC_API_KEY')) {
      return c.json({ error: 'AI unavailable — write your reply manually.' }, 503);
    }
    console.error('[suggest-reply]', err);
    return c.json({ error: 'AI unavailable — write your reply manually.' }, 502);
  }
});
