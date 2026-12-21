import { AiCreditsError, withAiCredits } from '../services/ai-credits.js';
import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';
import { getDb } from '../database.js';
import { getConversation, listConversations, updateConversation } from '../repositories/conversations.js';
import { getOrg } from '../repositories/orgs.js';
import { orgContext } from '../middleware/org-context.js';
import { dispatchReply } from '../services/reply-dispatcher.js';
import { assertCanSend, sendFailure } from '../services/can-send.js';
import { resolveSpaceScope, type Caller } from '../lib/space-access.js';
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

async function visibleConversation(db: ReturnType<typeof getDb>, caller: Caller, id: string) {
  const scope = await resolveSpaceScope(db, caller);
  return scope === undefined ? undefined : getConversation(db, caller.orgId, id, scope);
}

const callerOf = (c: Context<HonoEnv>): Caller => ({
  orgId: c.get('orgId'),
  userId: c.get('userId'),
  orgRole: c.get('orgRole'),
});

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
  const { status, type, held, spaceId } = c.req.query() as {
    status?: string;
    type?: string;
    held?: string;
    spaceId?: string;
  };
  const db = getDb();

  try {
    const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const isHeld = held === '1' || held === 'true';
    const rows = await listConversations(db, orgId, { status, type, held: isHeld, scope });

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
    const row = await visibleConversation(db, callerOf(c), id);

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

  const existing = await visibleConversation(db, callerOf(c), id);
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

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
    if (!(await visibleConversation(db, callerOf(c), id))) return c.json({ error: 'Conversation not found' }, 404);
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

  const existing = await visibleConversation(db, callerOf(c), id);
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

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

  const existing = await visibleConversation(db, callerOf(c), id);
  if (!existing) return c.json({ error: 'Conversation not found' }, 404);

  const currentNotes =
    (existing.internalNotes as Array<{ userId: string; note: string; createdAt: string }> | null) ?? [];
  const newNote = { userId, note, createdAt: new Date().toISOString() };

  const updated = await updateConversation(db, orgId, id, { internalNotes: [...currentNotes, newNote] });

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
    const conversation = await visibleConversation(db, callerOf(c), id);
    if (!conversation) return c.json({ error: 'Conversation not found' }, 404);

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
