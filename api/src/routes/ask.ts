import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import Anthropic from '@anthropic-ai/sdk';
import { AiCreditsError, withAiCredits } from '../services/ai-credits.js';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { loadWorkspaceSnapshotData, recordAsk } from '../repositories/workspace-snapshot.js';
import type { HonoEnv } from '../hono-types.js';
import { callerOf, resolveSpaceScope } from '../lib/space-access.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

const askSchema = z.object({
  question: z.string().min(1).max(500),
  spaceId: z.string().uuid().optional(),
});

export const askRoute = new Hono<HonoEnv>();

askRoute.use('/*', orgContext);

askRoute.post('/', zValidator('json', askSchema), async (c) => {
  const { question, spaceId } = c.req.valid('json');
  const userId = c.get('userId');
  const orgId = c.get('orgId');

  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
  const { org, recentAnnouncements, deliveryStats, partnerCount, channelCount, openConvs, resolvedConvs, freqHits } =
    await loadWorkspaceSnapshotData(db, orgId, scope);

  const snapshot = {
    org: { name: org?.name, plan: org?.plan },
    announcements: recentAnnouncements.map((a) => {
      const stats = deliveryStats.find((d) => d.announcementId === a.id);
      return {
        ...a,
        createdAt: a.createdAt.toISOString(),
        sendAt: a.sendAt?.toISOString() ?? null,
        delivery: stats
          ? {
              total: Number(stats.total),
              delivered: Number(stats.delivered),
              failed: Number(stats.failed),
              pending: Number(stats.pending),
            }
          : null,
      };
    }),
    summary: {
      totalPartners: Number(partnerCount?.total ?? 0),
      totalChannels: Number(channelCount?.total ?? 0),
      openConversations: Number(openConvs?.total ?? 0),
      resolvedConversations: Number(resolvedConvs?.total ?? 0),
      freqCapHitsThisWeek: Number(freqHits?.total ?? 0),
    },
  };

  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    return c.json(
      { error: 'AI assistant is not configured on this server. Add ANTHROPIC_API_KEY to the API environment.' },
      503,
    );
  }

  const appName = process.env['APP_NAME'] ?? 'ChannelOps';
  const model = aiModel('ask');

  let answer: string;
  try {
    const client = new Anthropic({ apiKey });
    const aiResponse = await withAiCredits(db, { orgId, userId }, 'ask', () =>
      client.messages.create({
        model,
        max_tokens: aiMaxTokens('ask'),
        system: `You are a data assistant for ${appName}, a B2B communication platform.
You have access to the operator's workspace data (provided below) and answer questions about their announcements, delivery performance, partners, and channels.
Be concise and factual. Format numbers clearly. Use plain text only — no markdown.
If the data is insufficient to answer the question fully, say so clearly.
Today's date: ${new Date().toISOString().split('T')[0]}`,
        messages: [
          {
            role: 'user',
            content: `Workspace data:\n${JSON.stringify(snapshot, null, 2)}\n\nQuestion: ${question}`,
          },
        ],
      }),
    );

    const firstBlock = aiResponse.content[0];
    answer = firstBlock && firstBlock.type === 'text' ? firstBlock.text : 'No answer generated.';
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ error: `AI assistant failed: ${msg}` }, 502);
  }

  await recordAsk(db, { orgId, ...(spaceId && { spaceId }), userId, question, answer });

  return c.json({ answer, queryType: 'nl_workspace_query' });
});
