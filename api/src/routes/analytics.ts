import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { and, eq, gte, lte, sql, count, sum, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';
import {
  deliveryLog,
  channels,
  channelSpaceAssignments,
  announcementAcks,
  partners,
  linkClicks,
  monitoredMessages,
} from '../db/schema.js';

export const analyticsRoute = new Hono<HonoEnv>();
analyticsRoute.use(orgContext);

const rangeSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  spaceId: z.string().uuid().optional(),
});

// GET /api/analytics/delivery
analyticsRoute.get('/delivery', zValidator('query', rangeSchema), async (c) => {
  const orgId = c.get('orgId');
  const { from, to, spaceId } = c.req.valid('query');
  const db = getDb();

  const fromDate = from ? new Date(from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const toDate = to ? new Date(to) : new Date();

  const channelSubquery = spaceId
    ? db
        .select({ id: channelSpaceAssignments.channelId })
        .from(channelSpaceAssignments)
        .where(eq(channelSpaceAssignments.spaceId, spaceId))
    : null;

  // Aggregate by platform
  const byPlatformRaw = await db
    .select({
      platform: channels.platform,
      sent: count(deliveryLog.id),
      delivered: sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`,
      failed: sql<number>`sum(case when ${deliveryLog.status} = 'failed' then 1 else 0 end)`,
    })
    .from(deliveryLog)
    .innerJoin(channels, eq(deliveryLog.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        gte(deliveryLog.sentAt, fromDate),
        lte(deliveryLog.sentAt, toDate),
        ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []),
      ),
    )
    .groupBy(channels.platform);

  const byPlatform = byPlatformRaw.map((row) => ({
    platform: row.platform,
    sent: Number(row.sent),
    delivered: Number(row.delivered),
    failed: Number(row.failed),
    rate: row.sent > 0 ? Math.round((Number(row.delivered) / Number(row.sent)) * 100) : 0,
  }));

  // Daily trend for last 30 days
  const trendRaw = await db
    .select({
      date: sql<string>`date_trunc('day', ${deliveryLog.sentAt})::date::text`,
      sent: count(deliveryLog.id),
      delivered: sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`,
    })
    .from(deliveryLog)
    .innerJoin(channels, eq(deliveryLog.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        gte(deliveryLog.sentAt, fromDate),
        lte(deliveryLog.sentAt, toDate),
        ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []),
      ),
    )
    .groupBy(sql`date_trunc('day', ${deliveryLog.sentAt})::date`)
    .orderBy(sql`date_trunc('day', ${deliveryLog.sentAt})::date`);

  const trend = trendRaw.map((row) => ({
    date: row.date,
    sent: Number(row.sent),
    delivered: Number(row.delivered),
  }));

  const totalSent = byPlatform.reduce((s, r) => s + r.sent, 0);
  const totalDelivered = byPlatform.reduce((s, r) => s + r.delivered, 0);
  const totalFailed = byPlatform.reduce((s, r) => s + r.failed, 0);

  return c.json({ byPlatform, trend, totalSent, totalDelivered, totalFailed });
});

// GET /api/analytics/acknowledgments
analyticsRoute.get('/acknowledgments', zValidator('query', rangeSchema), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();

  const partnerFilter = and(eq(partners.orgId, orgId), ...(spaceId ? [eq(partners.spaceId, spaceId)] : []));

  const totalRow = await db
    .select({
      requested: count(announcementAcks.id),
      confirmed: sql<number>`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end)`,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(partnerFilter);

  const requested = Number(totalRow[0]?.requested ?? 0);
  const confirmed = Number(totalRow[0]?.confirmed ?? 0);

  const byPartnerRaw = await db
    .select({
      partnerId: announcementAcks.partnerId,
      name: partners.name,
      confirmed: sql<number>`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end)`,
      total: count(announcementAcks.id),
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(partnerFilter)
    .groupBy(announcementAcks.partnerId, partners.name)
    .orderBy(sql`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end) desc`)
    .limit(50);

  const byPartner = byPartnerRaw.map((row) => ({
    partnerId: row.partnerId,
    name: row.name,
    confirmed: Number(row.confirmed),
    total: Number(row.total),
    rate: row.total > 0 ? Math.round((Number(row.confirmed) / Number(row.total)) * 100) : 0,
  }));

  // Weekly trend — last 12 weeks
  const twelveWeeksAgo = new Date(Date.now() - 12 * 7 * 24 * 60 * 60 * 1000);
  const trendRaw = await db
    .select({
      week: sql<string>`date_trunc('week', ${announcementAcks.createdAt})::date::text`,
      requested: count(announcementAcks.id),
      confirmed: sql<number>`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end)`,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(and(partnerFilter, gte(announcementAcks.createdAt, twelveWeeksAgo)))
    .groupBy(sql`date_trunc('week', ${announcementAcks.createdAt})::date`)
    .orderBy(sql`date_trunc('week', ${announcementAcks.createdAt})::date`);

  const trend = trendRaw.map((row) => ({
    date: row.week,
    rate: row.requested > 0 ? Math.round((Number(row.confirmed) / Number(row.requested)) * 100) : 0,
  }));

  return c.json({
    overall: { requested, confirmed, rate: requested > 0 ? Math.round((confirmed / requested) * 100) : 0 },
    byPartner,
    trend,
  });
});

// GET /api/analytics/platforms
analyticsRoute.get(
  '/platforms',
  zValidator('query', z.object({ spaceId: z.string().uuid().optional() })),
  async (c) => {
    const orgId = c.get('orgId');
    const { spaceId } = c.req.valid('query');
    const db = getDb();

    const channelSubquery = spaceId
      ? db
          .select({ id: channelSpaceAssignments.channelId })
          .from(channelSpaceAssignments)
          .where(eq(channelSpaceAssignments.spaceId, spaceId))
      : null;

    const deliveryRaw = await db
      .select({
        platform: channels.platform,
        channelCount: sql<number>`count(distinct ${channels.id})`,
        sent: count(deliveryLog.id),
        delivered: sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`,
        avgResponseMs: sql<number>`avg(extract(epoch from (${deliveryLog.sentAt} - ${deliveryLog.sentAt})) * 1000)`,
      })
      .from(channels)
      .leftJoin(deliveryLog, eq(deliveryLog.channelId, channels.id))
      .where(and(eq(channels.orgId, orgId), ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : [])))
      .groupBy(channels.platform);

    const ackRaw = await db
      .select({
        platform: announcementAcks.platform,
        total: count(announcementAcks.id),
        confirmed: sql<number>`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end)`,
      })
      .from(announcementAcks)
      .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
      .where(
        and(
          eq(partners.orgId, orgId),
          sql`${announcementAcks.platform} is not null`,
          ...(spaceId ? [eq(partners.spaceId, spaceId)] : []),
        ),
      )
      .groupBy(announcementAcks.platform);

    const ackByPlatform = new Map(ackRaw.map((r) => [r.platform, r]));

    const platformsResult = deliveryRaw.map((row) => {
      const ack = ackByPlatform.get(row.platform);
      const ackTotal = Number(ack?.total ?? 0);
      const ackConfirmed = Number(ack?.confirmed ?? 0);
      return {
        platform: row.platform,
        channelCount: Number(row.channelCount),
        deliveryRate: row.sent > 0 ? Math.round((Number(row.delivered) / Number(row.sent)) * 100) : 0,
        ackRate: ackTotal > 0 ? Math.round((ackConfirmed / ackTotal) * 100) : 0,
        avgResponseHours: 0, // would require message receive timestamp — default 0
      };
    });

    return c.json({ platforms: platformsResult });
  },
);

// GET /api/analytics/links
analyticsRoute.get('/links', zValidator('query', z.object({ spaceId: z.string().uuid().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();

  const channelSubquery = spaceId
    ? db
        .select({ id: channelSpaceAssignments.channelId })
        .from(channelSpaceAssignments)
        .where(eq(channelSpaceAssignments.spaceId, spaceId))
    : null;

  const channelFilter = and(
    eq(channels.orgId, orgId),
    ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []),
  );

  const topLinksRaw = await db
    .select({
      shortCode: linkClicks.shortCode,
      originalUrl: linkClicks.originalUrl,
      clicks: sum(linkClicks.clickCount),
      uniquePartners: sql<number>`count(distinct ${linkClicks.partnerId})`,
    })
    .from(linkClicks)
    .innerJoin(channels, eq(linkClicks.channelId, channels.id))
    .where(channelFilter)
    .groupBy(linkClicks.shortCode, linkClicks.originalUrl)
    .orderBy(sql`sum(${linkClicks.clickCount}) desc`)
    .limit(20);

  const totalClicksRaw = await db
    .select({ total: sum(linkClicks.clickCount) })
    .from(linkClicks)
    .innerJoin(channels, eq(linkClicks.channelId, channels.id))
    .where(channelFilter);

  const totalClicks = Number(totalClicksRaw[0]?.total ?? 0);

  const topLinks = topLinksRaw.map((r) => ({
    shortCode: r.shortCode,
    originalUrl: r.originalUrl,
    clicks: Number(r.clicks ?? 0),
    uniquePartners: Number(r.uniquePartners),
  }));

  return c.json({ topLinks, totalClicks, clickToAckRate: 0 });
});

// GET /api/analytics/classification — classification accuracy per channel
analyticsRoute.get(
  '/classification',
  zValidator('query', z.object({ spaceId: z.string().uuid().optional() })),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();

    try {
      const rows = await db
        .select({
          channelId: monitoredMessages.channelId,
          channelName: channels.name,
          platform: channels.platform,
          total: count(monitoredMessages.id),
          urgent: sql<number>`sum(case when ${monitoredMessages.classification} = 'urgent' then 1 else 0 end)`,
          followUp: sql<number>`sum(case when ${monitoredMessages.classification} = 'follow_up' then 1 else 0 end)`,
          noise: sql<number>`sum(case when ${monitoredMessages.classification} = 'noise' then 1 else 0 end)`,
          confirmation: sql<number>`sum(case when ${monitoredMessages.classification} = 'confirmation' then 1 else 0 end)`,
          reclassified: sql<number>`sum(case when ${monitoredMessages.reclassifiedAt} is not null then 1 else 0 end)`,
        })
        .from(monitoredMessages)
        .innerJoin(channels, eq(monitoredMessages.channelId, channels.id))
        .where(eq(monitoredMessages.orgId, orgId))
        .groupBy(monitoredMessages.channelId, channels.name, channels.platform);

      const data = rows.map((r) => {
        const total = Number(r.total);
        const reclassified = Number(r.reclassified);
        return {
          channelId: r.channelId,
          channelName: r.channelName,
          platform: r.platform,
          total,
          urgent: Number(r.urgent),
          followUp: Number(r.followUp),
          noise: Number(r.noise),
          confirmation: Number(r.confirmation),
          reclassified,
          accuracyPct: total > 0 ? Math.round((1 - reclassified / total) * 100) : null,
        };
      });

      return c.json({ data });
    } catch {
      return c.json({ error: 'Failed to load classification stats' }, 500);
    }
  },
);
