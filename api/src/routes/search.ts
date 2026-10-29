import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { and, eq, ilike, or } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';
import { announcements, partners, channels, monitoredMessages } from '../db/schema.js';

export const searchRoute = new Hono<HonoEnv>();
searchRoute.use(orgContext);

const searchSchema = z.object({
  q: z.string().min(1).max(200),
  spaceId: z.string().uuid().optional(),
});

searchRoute.get('/', zValidator('query', searchSchema), async c => {
  const orgId = c.get('orgId');
  const { q } = c.req.valid('query');
  const db = getDb();

  try {
  const [announcementResults, partnerResults, channelResults, conversationResults] = await Promise.all([
    // Announcements — title + source ILIKE search
    db
      .select({
        id: announcements.id,
        title: announcements.title,
        status: announcements.status,
        createdAt: announcements.createdAt,
      })
      .from(announcements)
      .where(
        and(
          eq(announcements.orgId, orgId),
          or(
            ilike(announcements.title, `%${q}%`),
            ilike(announcements.source, `%${q}%`)
          )
        )
      )
      .limit(5),

    // Partners — name ILIKE search
    db
      .select({ id: partners.id, name: partners.name })
      .from(partners)
      .where(
        and(
          eq(partners.orgId, orgId),
          ilike(partners.name, `%${q}%`)
        )
      )
      .limit(5),

    // Channels — ILIKE name search
    db
      .select({ id: channels.id, name: channels.name, platform: channels.platform })
      .from(channels)
      .where(
        and(
          eq(channels.orgId, orgId),
          ilike(channels.name, `%${q}%`)
        )
      )
      .limit(5),

    // Conversations (monitored messages used as conversations)
    db
      .select({
        id: monitoredMessages.id,
        body: monitoredMessages.body,
        status: monitoredMessages.status,
        classification: monitoredMessages.classification,
      })
      .from(monitoredMessages)
      .where(
        and(
          eq(monitoredMessages.orgId, orgId),
          ilike(monitoredMessages.body, `%${q}%`)
        )
      )
      .limit(5),
  ]);

  return c.json({
    announcements: announcementResults,
    partners: partnerResults,
    channels: channelResults,
    conversations: conversationResults.map(m => ({
      id: m.id,
      subject: m.body.slice(0, 100),
      status: m.status,
      classification: m.classification,
    })),
  });
  } catch {
    return c.json({ error: 'Search failed' }, 500);
  }
});
