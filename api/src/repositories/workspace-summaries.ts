import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  announcementAcks,
  announcements,
  channels,
  deliveryLog,
  monitoredMessages,
  partners,
  spaces,
} from '../db/index.js';
import { partnerNotRemoved } from '../lib/partner-visibility.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import { channelInScope } from './space-channels.js';

// Compact reads and two small writes for the MCP tools. Every query is scoped to `orgId`; delivery and
// acknowledgement counts are scoped through an announcement the caller has already loaded with `orgId`.

export async function listChannelSummaries(db: Db, orgId: string, limit: number) {
  return db
    .select({
      id: channels.id,
      name: channels.name,
      platform: channels.platform,
      env: channels.env,
      createdAt: channels.createdAt,
    })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), isNull(channels.removedAt)))
    .limit(limit);
}

export async function searchPartnerSummaries(db: Db, orgId: string, search: string | undefined, limit: number) {
  return db
    .select({ id: partners.id, name: partners.name, timezone: partners.timezone, createdAt: partners.createdAt })
    .from(partners)
    .where(
      and(
        eq(partners.orgId, orgId),
        partnerNotRemoved(),
        ...(search ? [sql`${partners.name} ILIKE ${'%' + search + '%'}`] : []),
      ),
    )
    .limit(limit);
}

export async function listAnnouncementSummaries(db: Db, orgId: string, status: string | undefined, limit: number) {
  return db
    .select({
      id: announcements.id,
      title: announcements.title,
      status: announcements.status,
      spaceId: announcements.spaceId,
      sendAt: announcements.sendAt,
      createdAt: announcements.createdAt,
    })
    .from(announcements)
    .where(and(eq(announcements.orgId, orgId), ...(status ? [eq(announcements.status, status)] : [])))
    .orderBy(sql`${announcements.createdAt} DESC`)
    .limit(limit);
}

export async function countDeliveriesByStatus(db: Db, announcementId: string) {
  return db
    .select({ status: deliveryLog.status, count: sql<number>`count(*)::int` })
    .from(deliveryLog)
    .where(eq(deliveryLog.announcementId, announcementId))
    .groupBy(deliveryLog.status);
}

export async function countConversationsByStatus(db: Db, orgId: string, scope: SpaceScope) {
  return db
    .select({ status: monitoredMessages.status, count: sql<number>`count(*)::int` })
    .from(monitoredMessages)
    .where(and(eq(monitoredMessages.orgId, orgId), channelInScope(db, monitoredMessages.channelId, scope)))
    .groupBy(monitoredMessages.status);
}

export async function listSpaceSummaries(db: Db, orgId: string, limit: number) {
  return db
    .select({ id: spaces.id, name: spaces.name, createdAt: spaces.createdAt })
    .from(spaces)
    .where(eq(spaces.orgId, orgId))
    .limit(limit);
}

export async function listAckStatuses(db: Db, announcementId: string) {
  return db
    .select({ status: announcementAcks.status })
    .from(announcementAcks)
    .where(eq(announcementAcks.announcementId, announcementId));
}

/** A new draft announcement. Returns its id and creation time. */
export async function createDraftAnnouncement(
  db: Db,
  data: { orgId: string; spaceId: string; title: string; source: string; createdBy: string },
) {
  const [created] = await db
    .insert(announcements)
    .values({ ...data, status: 'draft' })
    .returning({ id: announcements.id, createdAt: announcements.createdAt });
  return created;
}

export async function markAnnouncementPendingApproval(db: Db, orgId: string, id: string) {
  await db
    .update(announcements)
    .set({ status: 'pending_approval' })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId)));
}
