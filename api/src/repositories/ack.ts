import { and, eq, ne } from 'drizzle-orm';
import { announcementAcks, partners } from '../db/index.js';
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
      partnerName: partners.name,
      channelId: announcementAcks.channelId,
      status: announcementAcks.status,
      acknowledgedAt: announcementAcks.acknowledgedAt,
      extensionNote: announcementAcks.extensionNote,
      platform: announcementAcks.platform,
      createdAt: announcementAcks.createdAt,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(and(eq(announcementAcks.announcementId, announcementId), eq(partners.orgId, orgId)));
}

export async function listPendingAcksWithPartner(db: Db, orgId: string, announcementId: string) {
  return db
    .select({
      partnerId: announcementAcks.partnerId,
      ackToken: announcementAcks.ackToken,
      partnerName: partners.name,
      partnerMeta: partners.meta,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(
      and(
        eq(announcementAcks.announcementId, announcementId),
        eq(announcementAcks.status, 'pending'),
        eq(partners.orgId, orgId),
      ),
    );
}
