import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import {
  getAckByPartner,
  getAckTotals,
  getAckWeeklyTrend,
  getClassificationByChannel,
  getDeliveryByPlatform,
  getDeliveryTrend,
  getPlatformAcks,
  getPlatformDelivery,
  getTopLinks,
  getTotalLinkClicks,
} from '../repositories/analytics.js';
import { callerOf, resolveSpaceScope } from '../lib/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const analyticsRoute = new Hono<HonoEnv>();

const NOT_FOUND = { error: 'That Space was not found.' };

analyticsRoute.use(orgContext);

const rangeSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  spaceId: z.string().optional(),
});

// GET /api/analytics/delivery
analyticsRoute.get('/delivery', zValidator('query', rangeSchema), async (c) => {
  const orgId = c.get('orgId');
  const { from, to, spaceId } = c.req.valid('query');
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json(NOT_FOUND, 404);

  const fromDate = from ? new Date(from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const toDate = to ? new Date(to) : new Date();

  // Aggregate by platform
  const byPlatformRaw = await getDeliveryByPlatform(db, orgId, fromDate, toDate, scope);

  const byPlatform = byPlatformRaw.map((row) => ({
    platform: row.platform,
    sent: Number(row.sent),
    delivered: Number(row.delivered),
    failed: Number(row.failed),
    rate: row.sent > 0 ? Math.round((Number(row.delivered) / Number(row.sent)) * 100) : 0,
  }));

  // Daily trend for last 30 days
  const trendRaw = await getDeliveryTrend(db, orgId, fromDate, toDate, scope);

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
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json(NOT_FOUND, 404);

  const totalRow = await getAckTotals(db, orgId, scope);

  const requested = Number(totalRow?.requested ?? 0);
  const confirmed = Number(totalRow?.confirmed ?? 0);

  const byPartnerRaw = await getAckByPartner(db, orgId, scope);

  const byPartner = byPartnerRaw.map((row) => ({
    partnerId: row.partnerId,
    name: row.name,
    confirmed: Number(row.confirmed),
    total: Number(row.total),
    rate: row.total > 0 ? Math.round((Number(row.confirmed) / Number(row.total)) * 100) : 0,
  }));

  // Weekly trend — last 12 weeks
  const twelveWeeksAgo = new Date(Date.now() - 12 * 7 * 24 * 60 * 60 * 1000);
  const trendRaw = await getAckWeeklyTrend(db, orgId, twelveWeeksAgo, scope);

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
analyticsRoute.get('/platforms', zValidator('query', z.object({ spaceId: z.string().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json(NOT_FOUND, 404);

  const deliveryRaw = await getPlatformDelivery(db, orgId, scope);
  const ackRaw = await getPlatformAcks(db, orgId, scope);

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
      avgResponseHours: ack?.avgConfirmHours == null ? null : Math.round(Number(ack.avgConfirmHours) * 100) / 100,
    };
  });

  return c.json({ platforms: platformsResult });
});

// GET /api/analytics/links
analyticsRoute.get('/links', zValidator('query', z.object({ spaceId: z.string().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json(NOT_FOUND, 404);

  const topLinksRaw = await getTopLinks(db, orgId, scope);
  const totalClicksRaw = await getTotalLinkClicks(db, orgId, scope);

  const totalClicks = Number(totalClicksRaw?.total ?? 0);

  const topLinks = topLinksRaw.map((r) => ({
    announcementId: r.announcementId,
    originalUrl: r.originalUrl,
    clicks: Number(r.clicks ?? 0),
    uniquePartners: Number(r.uniquePartners),
  }));

  return c.json({ topLinks, totalClicks, clickToAckRate: 0 });
});

// GET /api/analytics/classification — classification accuracy per channel
analyticsRoute.get('/classification', zValidator('query', z.object({ spaceId: z.string().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json(NOT_FOUND, 404);

  try {
    const rows = await getClassificationByChannel(db, orgId, scope);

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
});
