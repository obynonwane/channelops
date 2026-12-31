import { and, desc, eq, lte, ne, sql } from 'drizzle-orm';
import { announcementAcks, announcementConfirmations, announcements, partners } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Cross-organisation: the confirmation link carries only its token, and the token is the credential. */
export async function getAckByTokenAcrossOrgs(db: Db, token: string) {
  return db.query.announcementAcks.findFirst({ where: eq(announcementAcks.ackToken, token) });
}

export async function markAckAcknowledgedByToken(db: Db, token: string, platform = 'email') {
  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: new Date(), platform })
    .where(and(eq(announcementAcks.ackToken, token), ne(announcementAcks.status, 'acknowledged')));
}

export async function markAckExtendedByToken(db: Db, token: string, note: string | null) {
  await db
    .update(announcementAcks)
    .set({ status: 'extended', extensionNote: note })
    .where(eq(announcementAcks.ackToken, token));
}

export async function listAnnouncementAcks(db: Db, orgId: string, announcementId: string) {
  return db
    .select({
      id: announcementAcks.id,
      partnerId: announcementAcks.partnerId,
      partnerName: sql<string>`coalesce(${partners.name}, ${announcementAcks.channelLabel}, 'A channel')`,
      channelId: announcementAcks.channelId,
      status: announcementAcks.status,
      acknowledgedAt: announcementAcks.acknowledgedAt,
      extensionNote: announcementAcks.extensionNote,
      platform: announcementAcks.platform,
      createdAt: announcementAcks.createdAt,
    })
    .from(announcementAcks)
    .innerJoin(announcements, eq(announcementAcks.announcementId, announcements.id))
    .leftJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(and(eq(announcementAcks.announcementId, announcementId), eq(announcements.orgId, orgId)));
}

export async function listPendingAcksWithPartner(db: Db, orgId: string, announcementId: string) {
  return db
    .select({
      partnerId: announcementAcks.partnerId,
      ackToken: announcementAcks.ackToken,
      partnerName: sql<string>`coalesce(${partners.name}, ${announcementAcks.channelLabel}, 'A channel')`,
      partnerMeta: partners.meta,
    })
    .from(announcementAcks)
    .innerJoin(announcements, eq(announcementAcks.announcementId, announcements.id))
    .leftJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(
      and(
        eq(announcementAcks.announcementId, announcementId),
        eq(announcementAcks.status, 'pending'),
        eq(announcements.orgId, orgId),
      ),
    );
}

/** How many people confirmed each confirmation of an announcement, by confirmation id. */
export async function countAckConfirmations(db: Db, orgId: string, announcementId: string) {
  return db
    .select({ ackId: announcementConfirmations.ackId, total: sql<number>`count(*)::int` })
    .from(announcementConfirmations)
    .innerJoin(announcements, eq(announcementConfirmations.announcementId, announcements.id))
    .where(and(eq(announcementConfirmations.announcementId, announcementId), eq(announcements.orgId, orgId)))
    .groupBy(announcementConfirmations.ackId);
}

export const NAMES_PER_CHANNEL = 10;

/** The newest people who pressed Confirm, at most ten for each channel of an announcement. */
export async function listAckConfirmations(db: Db, orgId: string, announcementId: string) {
  const ranked = db
    .select({
      ackId: announcementConfirmations.ackId,
      name: announcementConfirmations.displayName,
      at: announcementConfirmations.confirmedAt,
      place:
        sql<number>`row_number() over (partition by ${announcementConfirmations.ackId} order by ${announcementConfirmations.confirmedAt} desc)`.as(
          'place',
        ),
    })
    .from(announcementConfirmations)
    .innerJoin(announcements, eq(announcementConfirmations.announcementId, announcements.id))
    .where(and(eq(announcementConfirmations.announcementId, announcementId), eq(announcements.orgId, orgId)))
    .as('ranked');
  return db
    .select({ ackId: ranked.ackId, name: ranked.name, at: ranked.at })
    .from(ranked)
    .where(lte(ranked.place, NAMES_PER_CHANNEL))
    .orderBy(desc(ranked.at))
    .limit(NAMES_PER_CHANNEL * 1000);
}
