import { and, count, eq, gte, isNull, sql } from 'drizzle-orm';
import { channelHealth, channels, frequencyLog, partnerPortalTokens, partners } from '../db/index.js';
import type { Db } from '../db/index.js';

export type EngagementStatus = 'active' | 'at_risk' | 'inactive';

/** Returns whether the partner exists in the organisation. */
export async function setPartnerLanguage(
  db: Db,
  orgId: string,
  partnerId: string,
  preferredLanguage: string,
): Promise<boolean> {
  const [updated] = await db
    .update(partners)
    .set({ preferredLanguage })
    .where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)))
    .returning({ id: partners.id });
  return !!updated;
}

/** Partners in one space with how many channels each has, optionally only one engagement status. */
/** Remove marks a partner suppressed in its meta; it stays for history but is left out of lists and search. */
export const partnerNotRemoved = sql`coalesce(${partners.meta}->>'suppressed', 'false') <> 'true'`;

export async function listPartnersWithChannelCount(db: Db, orgId: string, spaceId: string, engagement?: string) {
  const conditions = [eq(partners.orgId, orgId), eq(partners.spaceId, spaceId), partnerNotRemoved];
  if (engagement && ['active', 'at_risk', 'inactive'].includes(engagement)) {
    conditions.push(eq(partners.engagementStatus, engagement));
  }
  return db
    .select({
      id: partners.id,
      name: partners.name,
      meta: partners.meta,
      createdAt: partners.createdAt,
      engagementStatus: partners.engagementStatus,
      lastContactedAt: partners.lastContactedAt,
      channelCount: sql<number>`count(${channels.id})::int`,
    })
    .from(partners)
    .leftJoin(channels, and(eq(channels.partnerId, partners.id), isNull(channels.removedAt)))
    .where(and(...conditions))
    .groupBy(partners.id)
    .orderBy(partners.name);
}

export async function getVisiblePartner(db: Db, orgId: string, id: string) {
  const partner = await getPartner(db, orgId, id);
  return (partner?.meta as { suppressed?: unknown } | null)?.suppressed === true ? undefined : partner;
}

export async function getPartner(db: Db, orgId: string, id: string) {
  return db.query.partners.findFirst({ where: and(eq(partners.id, id), eq(partners.orgId, orgId)) });
}

export async function listPartnerChannels(db: Db, orgId: string, partnerId: string) {
  return db.query.channels.findMany({
    where: and(eq(channels.partnerId, partnerId), eq(channels.orgId, orgId), isNull(channels.removedAt)),
  });
}

/** The partner's channels, each with its health; a channel nobody has checked yet reads connected. */
export async function listPartnerChannelsWithHealth(db: Db, orgId: string, partnerId: string) {
  const rows = await db
    .select({
      channel: channels,
      healthStatus: channelHealth.status,
      disconnectedAt: channelHealth.disconnectedAt,
    })
    .from(channels)
    .leftJoin(channelHealth, eq(channelHealth.channelId, channels.id))
    .where(and(eq(channels.partnerId, partnerId), eq(channels.orgId, orgId), isNull(channels.removedAt)))
    .orderBy(channels.name);
  return rows.map(({ channel, healthStatus, disconnectedAt }) => ({
    ...channel,
    healthStatus: healthStatus ?? 'connected',
    disconnectedAt,
  }));
}

export async function createPartner(
  db: Db,
  data: { orgId: string; spaceId: string; name: string; meta: Record<string, unknown> },
) {
  const [created] = await db.insert(partners).values(data).returning();
  return created;
}

export async function updatePartner(
  db: Db,
  orgId: string,
  id: string,
  changes: { name?: string; meta: Record<string, unknown> },
) {
  const [updated] = await db
    .update(partners)
    .set(changes)
    .where(and(eq(partners.id, id), eq(partners.orgId, orgId)))
    .returning();
  return updated;
}

export async function deletePartner(db: Db, orgId: string, id: string) {
  await db.delete(partners).where(and(eq(partners.id, id), eq(partners.orgId, orgId)));
}

export async function countPartnerSendsSince(db: Db, orgId: string, partnerId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(frequencyLog)
    .where(and(eq(frequencyLog.orgId, orgId), eq(frequencyLog.partnerId, partnerId), gte(frequencyLog.sentAt, since)));
  return Number(row?.n ?? 0);
}

export async function getPartnerPortalToken(db: Db, orgId: string, partnerId: string) {
  return db.query.partnerPortalTokens.findFirst({
    where: and(eq(partnerPortalTokens.orgId, orgId), eq(partnerPortalTokens.partnerId, partnerId)),
  });
}

export async function createPartnerPortalToken(db: Db, orgId: string, partnerId: string, token: string) {
  const [created] = await db.insert(partnerPortalTokens).values({ orgId, partnerId, token }).returning();
  return created;
}

/** Replaces the partner's portal token (creating it if there is none). */
export async function replacePartnerPortalToken(db: Db, orgId: string, partnerId: string, token: string) {
  await db
    .insert(partnerPortalTokens)
    .values({ orgId, partnerId, token })
    .onConflictDoUpdate({ target: partnerPortalTokens.partnerId, set: { token, createdAt: new Date() } });
}

export async function suppressPartner(db: Db, orgId: string, id: string, meta: Record<string, unknown>) {
  await db
    .update(partners)
    .set({ meta })
    .where(and(eq(partners.id, id), eq(partners.orgId, orgId)));
}

export async function markContactVerificationSent(db: Db, orgId: string, id: string) {
  await db
    .update(partners)
    .set({ contactVerificationSentAt: new Date() })
    .where(and(eq(partners.id, id), eq(partners.orgId, orgId)));
}

/** Saves a partner's own language and preferred channel choices. */
export async function updatePartnerPreferences(
  db: Db,
  orgId: string,
  partnerId: string,
  updates: Record<string, unknown>,
) {
  await db
    .update(partners)
    .set(updates)
    .where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)));
}

/** Adds a partner from an import row; one with the same name already in the space is left alone. */
export async function importPartner(
  db: Db,
  data: { orgId: string; spaceId: string; name: string; meta: Record<string, unknown> },
) {
  await db.insert(partners).values(data).onConflictDoNothing();
}

/** Adds the partner if new and returns its id; undefined when it already existed. */
export async function insertPartnerIfNew(db: Db, data: { orgId: string; spaceId: string; name: string }) {
  const [partner] = await db.insert(partners).values(data).onConflictDoNothing().returning();
  return partner?.id;
}

/** Every partner of the organisation, for evaluating a segment's rules. */
export async function listAllPartners(db: Db, orgId: string) {
  return db.query.partners.findMany({ where: eq(partners.orgId, orgId) });
}
