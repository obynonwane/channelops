import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { announcements, deliveryLog, partnerChannelPauses, partnerPortalTokens } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Cross-organisation: the public partner portal is reached with a token alone, which identifies the partner and organisation. */
export async function findPortalTokenAcrossOrgs(db: Db, token: string) {
  return db.query.partnerPortalTokens.findFirst({ where: eq(partnerPortalTokens.token, token) });
}

/**
 * Sets the row-level-security organisation for the connection. Session-level, as it always was here: on a pooled
 * connection it stays set after the request.
 */
export async function setSessionOrgContext(db: Db, orgId: string) {
  await db.execute(sql`SELECT set_config('app.org_id', ${orgId}, false)`);
}

export async function touchPortalToken(db: Db, orgId: string, tokenId: string) {
  await db
    .update(partnerPortalTokens)
    .set({ lastAccessedAt: new Date() })
    .where(and(eq(partnerPortalTokens.id, tokenId), eq(partnerPortalTokens.orgId, orgId)));
}

// Pauses and delivery rows have no organisation column of their own: callers pass channel ids that belong to the
// token's partner, which are already scoped to the organisation.

export async function listPartnerChannelPauses(db: Db, partnerId: string, channelIds: string[]) {
  return db
    .select({ channelId: partnerChannelPauses.channelId, pausedAt: partnerChannelPauses.pausedAt })
    .from(partnerChannelPauses)
    .where(and(eq(partnerChannelPauses.partnerId, partnerId), inArray(partnerChannelPauses.channelId, channelIds)));
}

/** Up to 20 deliveries to these channels since `since`, newest first, for announcements of the organisation. */
export async function listRecentDeliveriesToChannels(db: Db, orgId: string, channelIds: string[], since: Date) {
  return db
    .select({
      announcementId: deliveryLog.announcementId,
      channelId: deliveryLog.channelId,
      sentAt: deliveryLog.sentAt,
      status: deliveryLog.status,
    })
    .from(deliveryLog)
    .innerJoin(announcements, eq(deliveryLog.announcementId, announcements.id))
    .where(
      and(eq(announcements.orgId, orgId), inArray(deliveryLog.channelId, channelIds), gte(deliveryLog.sentAt, since)),
    )
    .orderBy(desc(deliveryLog.sentAt))
    .limit(20);
}

export async function markDeliveryAcked(db: Db, announcementId: string, channelId: string) {
  await db
    .update(deliveryLog)
    .set({ status: 'acked' })
    .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
}

export async function pausePartnerChannel(db: Db, partnerId: string, channelId: string) {
  await db.insert(partnerChannelPauses).values({ partnerId, channelId }).onConflictDoNothing();
}

export async function unpausePartnerChannel(db: Db, partnerId: string, channelId: string) {
  await db
    .delete(partnerChannelPauses)
    .where(and(eq(partnerChannelPauses.partnerId, partnerId), eq(partnerChannelPauses.channelId, channelId)));
}
