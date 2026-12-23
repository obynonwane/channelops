import { and, asc, count, eq, gte, isNull, sql } from 'drizzle-orm';
import {
  channelHealth,
  channelSpaceAssignments,
  channels,
  frequencyLog,
  partnerPortalTokens,
  partners,
} from '../db/index.js';
import { partnerNotRemoved } from '../lib/partner-visibility.js';
import type { Db } from '../db/index.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';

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

export const TAG_SUGGESTION_LIMIT = 50;

/** The tags used by a Space's partners, most used first. Removed partners and metadata that is not a list are left out. */
export async function topPartnerTags(db: Db, orgId: string, spaceId: string) {
  const rows = await db.execute(sql`
    select min(t.tag) as tag, count(distinct ${partners.id})::int as count
    from ${partners}
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(${partners.meta}->'tags') = 'array' then ${partners.meta}->'tags' else '[]'::jsonb end
    ) as t(tag)
    where ${partners.orgId} = ${orgId} and ${partners.spaceId} = ${spaceId} and ${partnerNotRemoved()}
      and btrim(t.tag) <> ''
    group by lower(btrim(t.tag))
    order by count(distinct ${partners.id}) desc, lower(btrim(t.tag)) asc
    limit ${TAG_SUGGESTION_LIMIT}`);
  return rows as unknown as { tag: string; count: number }[];
}

/** One keyset page, in name order, of the channels in the partner's Space that no partner is linked to yet. */
export async function listLinkableChannelsPage(
  db: Db,
  orgId: string,
  partner: { id: string; spaceId: string },
  page: { limit: number; after?: PageCursor | undefined },
  q?: string,
) {
  const linkableName = sql<string>`lower(${channels.name})`;
  const like = q?.trim() ? `%${escapeLike(q.trim())}%` : undefined;
  const after = page.after
    ? sql`(${linkableName}, ${channels.id}) > (${page.after.v}, ${page.after.id}::uuid)`
    : undefined;
  return db
    .select({ id: channels.id, name: channels.name, platform: channels.platform, sortKey: linkableName })
    .from(channels)
    .innerJoin(channelSpaceAssignments, eq(channelSpaceAssignments.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        eq(channelSpaceAssignments.spaceId, partner.spaceId),
        isNull(channels.partnerId),
        isNull(channels.removedAt),
        like ? sql`${channels.name} ilike ${like}` : undefined,
        after,
      ),
    )
    .orderBy(asc(linkableName), asc(channels.id))
    .limit(page.limit + 1);
}
