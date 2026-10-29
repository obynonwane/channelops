import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { and, eq, gte, count, sql, inArray } from 'drizzle-orm';
import Anthropic from '@anthropic-ai/sdk';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import {
  orgs,
  announcements,
  deliveryLog,
  partners,
  channels,
  monitoredMessages,
  frequencyLog,
  askLog,
} from '../db/schema.js';
import type { HonoEnv } from '../hono-types.js';

const askSchema = z.object({
  question: z.string().min(1).max(500),
  spaceId: z.string().uuid().optional(),
});

export const askRoute = new Hono<HonoEnv>();

askRoute.use('/*', orgContext);

askRoute.post(
  '/',
  zValidator('json', askSchema),
  async c => {
    const { question, spaceId } = c.req.valid('json');
    const userId = c.get('userId');
    const orgId = c.get('orgId');

    const db = getDb();
    const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // Recent announcements (last 30 days)
    const recentAnnouncements = await db.query.announcements.findMany({
      where: and(
        eq(announcements.orgId, orgId),
        gte(announcements.createdAt, thirtyDaysAgo),
        ...(spaceId ? [eq(announcements.spaceId, spaceId)] : [])
      ),
      columns: {
        id: true,
        title: true,
        emailSubject: true,
        status: true,
        createdAt: true,
        sendAt: true,
      },
      limit: 50,
    });

    // Delivery stats per announcement
    const announcementIds = recentAnnouncements.map(a => a.id);
    const deliveryStats =
      announcementIds.length > 0
        ? await db
            .select({
              announcementId: deliveryLog.announcementId,
              total: count(),
              delivered: sql<number>`cast(count(*) filter (where ${deliveryLog.status} = 'sent' or ${deliveryLog.status} = 'delivered') as int)`,
              failed: sql<number>`cast(count(*) filter (where ${deliveryLog.status} = 'failed' or ${deliveryLog.status} = 'permanently_failed') as int)`,
              pending: sql<number>`cast(count(*) filter (where ${deliveryLog.status} = 'pending' or ${deliveryLog.status} = 'sending') as int)`,
            })
            .from(deliveryLog)
            .where(inArray(deliveryLog.announcementId, announcementIds))
            .groupBy(deliveryLog.announcementId)
        : [];

    // Totals
    const [partnerCount] = await db
      .select({ total: count() })
      .from(partners)
      .where(eq(partners.orgId, orgId));

    const [channelCount] = await db
      .select({ total: count() })
      .from(channels)
      .where(eq(channels.orgId, orgId));

    const [openConvs] = await db
      .select({ total: count() })
      .from(monitoredMessages)
      .where(and(eq(monitoredMessages.orgId, orgId), eq(monitoredMessages.status, 'pending')));

    const [resolvedConvs] = await db
      .select({ total: count() })
      .from(monitoredMessages)
      .where(and(eq(monitoredMessages.orgId, orgId), eq(monitoredMessages.status, 'resolved')));

    const [freqHits] = await db
      .select({ total: count() })
      .from(frequencyLog)
      .where(
        and(
          eq(frequencyLog.orgId, orgId),
          gte(frequencyLog.sentAt, sevenDaysAgo)
        )
      );

    const snapshot = {
      org: { name: org?.name, plan: org?.plan },
      announcements: recentAnnouncements.map(a => {
        const stats = deliveryStats.find(d => d.announcementId === a.id);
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
    const model = process.env['AI_ASK_MODEL'] ?? 'claude-haiku-4-5-20251001';

    let answer: string;
    try {
      const client = new Anthropic({ apiKey });
      const aiResponse = await client.messages.create({
        model,
        max_tokens: 512,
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
      });

      const firstBlock = aiResponse.content[0];
      answer = firstBlock && firstBlock.type === 'text' ? firstBlock.text : 'No answer generated.';
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      return c.json({ error: `AI assistant failed: ${msg}` }, 502);
    }

    await db.insert(askLog).values({
      orgId,
      ...(spaceId && { spaceId }),
      userId,
      question,
      answer,
    });

    return c.json({ answer, queryType: 'nl_workspace_query' });
  }
);
