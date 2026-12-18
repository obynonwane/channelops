import { and, count, eq, gte, inArray, lte, sql, sum } from 'drizzle-orm';
import {
  announcementAcks,
  channelSpaceAssignments,
  channels,
  deliveryLog,
  linkClicks,
  monitoredMessages,
  partners,
} from '../db/schema.js';
import type { Db } from '../db/index.js';

// Every query here is scoped to the organisation (directly, or through the channel or partner it joins).

const SENT_COUNT = sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`;
const ACKED_COUNT = sql<number>`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end)`;

function spaceChannelIds(db: Db, spaceId: string | undefined) {
  return spaceId
    ? db
        .select({ id: channelSpaceAssignments.channelId })
        .from(channelSpaceAssignments)
        .where(eq(channelSpaceAssignments.spaceId, spaceId))
    : null;
}

export async function getDeliveryByPlatform(db: Db, orgId: string, from: Date, to: Date, spaceId?: string) {
  const channelSubquery = spaceChannelIds(db, spaceId);
  return db
    .select({
      platform: channels.platform,
      sent: count(deliveryLog.id),
      delivered: SENT_COUNT,
      failed: sql<number>`sum(case when ${deliveryLog.status} = 'failed' then 1 else 0 end)`,
    })
    .from(deliveryLog)
    .innerJoin(channels, eq(deliveryLog.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        gte(deliveryLog.sentAt, from),
        lte(deliveryLog.sentAt, to),
        ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []),
      ),
    )
    .groupBy(channels.platform);
}

export async function getDeliveryTrend(db: Db, orgId: string, from: Date, to: Date, spaceId?: string) {
  const channelSubquery = spaceChannelIds(db, spaceId);
  return db
    .select({
      date: sql<string>`date_trunc('day', ${deliveryLog.sentAt})::date::text`,
      sent: count(deliveryLog.id),
      delivered: SENT_COUNT,
    })
    .from(deliveryLog)
    .innerJoin(channels, eq(deliveryLog.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        gte(deliveryLog.sentAt, from),
        lte(deliveryLog.sentAt, to),
        ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []),
      ),
    )
    .groupBy(sql`date_trunc('day', ${deliveryLog.sentAt})::date`)
    .orderBy(sql`date_trunc('day', ${deliveryLog.sentAt})::date`);
}

const partnerFilter = (orgId: string, spaceId?: string) =>
  and(eq(partners.orgId, orgId), ...(spaceId ? [eq(partners.spaceId, spaceId)] : []));

export async function getAckTotals(db: Db, orgId: string, spaceId?: string) {
  const rows = await db
    .select({ requested: count(announcementAcks.id), confirmed: ACKED_COUNT })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(partnerFilter(orgId, spaceId));
  return rows[0];
}

export async function getAckByPartner(db: Db, orgId: string, spaceId?: string) {
  return db
    .select({
      partnerId: announcementAcks.partnerId,
      name: partners.name,
      confirmed: ACKED_COUNT,
      total: count(announcementAcks.id),
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(partnerFilter(orgId, spaceId))
    .groupBy(announcementAcks.partnerId, partners.name)
    .orderBy(sql`sum(case when ${announcementAcks.status} = 'acknowledged' then 1 else 0 end) desc`)
    .limit(50);
}

export async function getAckWeeklyTrend(db: Db, orgId: string, since: Date, spaceId?: string) {
  return db
    .select({
      week: sql<string>`date_trunc('week', ${announcementAcks.createdAt})::date::text`,
      requested: count(announcementAcks.id),
      confirmed: ACKED_COUNT,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(and(partnerFilter(orgId, spaceId), gte(announcementAcks.createdAt, since)))
    .groupBy(sql`date_trunc('week', ${announcementAcks.createdAt})::date`)
    .orderBy(sql`date_trunc('week', ${announcementAcks.createdAt})::date`);
}

export async function getPlatformDelivery(db: Db, orgId: string, spaceId?: string) {
  const channelSubquery = spaceChannelIds(db, spaceId);
  return db
    .select({
      platform: channels.platform,
      channelCount: sql<number>`count(distinct ${channels.id})`,
      sent: count(deliveryLog.id),
      delivered: SENT_COUNT,
    })
    .from(channels)
    .leftJoin(deliveryLog, eq(deliveryLog.channelId, channels.id))
    .where(and(eq(channels.orgId, orgId), ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : [])))
    .groupBy(channels.platform);
}

export async function getPlatformAcks(db: Db, orgId: string, spaceId?: string) {
  const platform = sql<string>`coalesce(${channels.platform}, ${announcementAcks.platform})`;
  return db
    .select({
      platform,
      total: count(announcementAcks.id),
      confirmed: ACKED_COUNT,
      avgConfirmHours: sql<
        number | null
      >`avg(extract(epoch from (${announcementAcks.acknowledgedAt} - ${deliveryLog.sentAt})) / 3600) filter (where ${announcementAcks.status} = 'acknowledged')`,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .leftJoin(channels, eq(channels.id, announcementAcks.channelId))
    .leftJoin(
      deliveryLog,
      and(
        eq(deliveryLog.announcementId, announcementAcks.announcementId),
        eq(deliveryLog.channelId, announcementAcks.channelId),
      ),
    )
    .where(
      and(
        eq(partners.orgId, orgId),
        sql`${platform} is not null`,
        eq(deliveryLog.status, 'sent'),
        ...(spaceId ? [eq(partners.spaceId, spaceId)] : []),
      ),
    )
    .groupBy(platform);
}

function channelFilter(db: Db, orgId: string, spaceId?: string) {
  const channelSubquery = spaceChannelIds(db, spaceId);
  return and(eq(channels.orgId, orgId), ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []));
}

export async function getTopLinks(db: Db, orgId: string, spaceId?: string) {
  return db
    .select({
      announcementId: linkClicks.announcementId,
      originalUrl: linkClicks.originalUrl,
      clicks: sum(linkClicks.clickCount),
      uniquePartners: sql<number>`count(distinct ${linkClicks.partnerId})`,
    })
    .from(linkClicks)
    .innerJoin(channels, eq(linkClicks.channelId, channels.id))
    .where(channelFilter(db, orgId, spaceId))
    .groupBy(linkClicks.announcementId, linkClicks.originalUrl)
    .orderBy(sql`sum(${linkClicks.clickCount}) desc`)
    .limit(20);
}

export async function getTotalLinkClicks(db: Db, orgId: string, spaceId?: string) {
  const rows = await db
    .select({ total: sum(linkClicks.clickCount) })
    .from(linkClicks)
    .innerJoin(channels, eq(linkClicks.channelId, channels.id))
    .where(channelFilter(db, orgId, spaceId));
  return rows[0];
}

export async function getClassificationByChannel(db: Db, orgId: string) {
  return db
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
}
