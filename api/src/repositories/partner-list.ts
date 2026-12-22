import { and, asc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { channels, partners } from '../db/index.js';
import type { Db } from '../db/index.js';
import { partnerNotRemoved } from '../lib/partner-visibility.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';

export type PartnerListFilter = {
  q?: string | undefined;
  engagement?: 'active' | 'at_risk' | 'inactive' | undefined;
};

const sortName = sql<string>`lower(${partners.name})`;

function matching(orgId: string, spaceId: string, filter: PartnerListFilter) {
  const conditions = [eq(partners.orgId, orgId), eq(partners.spaceId, spaceId), partnerNotRemoved()];
  const q = filter.q?.trim();
  if (q) {
    const like = `%${escapeLike(q)}%`;
    const found = or(
      ilike(partners.name, like),
      sql`${partners.meta}->>'contactName' ilike ${like}`,
      sql`${partners.meta}->>'contactEmail' ilike ${like}`,
    );
    if (found) conditions.push(found);
  }
  if (filter.engagement) conditions.push(eq(partners.engagementStatus, filter.engagement));
  return and(...conditions);
}

/** How many live channels each of these partners has. */
async function channelCounts(db: Db, orgId: string, partnerIds: string[]) {
  if (partnerIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ partnerId: channels.partnerId, n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), inArray(channels.partnerId, partnerIds), isNull(channels.removedAt)))
    .groupBy(channels.partnerId);
  return new Map(rows.map((row) => [row.partnerId ?? '', row.n]));
}

/** One keyset page of a Space's partners in name order. Channel counts are worked out for the page's rows only; the total on the first page only. */
export async function listPartnersPage(
  db: Db,
  orgId: string,
  spaceId: string,
  filter: PartnerListFilter,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const where = matching(orgId, spaceId, filter);
  const after = page.after ? sql`(${sortName}, ${partners.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [found, totals] = await Promise.all([
    db
      .select({
        id: partners.id,
        name: partners.name,
        meta: partners.meta,
        createdAt: partners.createdAt,
        engagementStatus: partners.engagementStatus,
        lastContactedAt: partners.lastContactedAt,
        sortKey: sortName,
      })
      .from(partners)
      .where(and(where, after))
      .orderBy(asc(sortName), asc(partners.id))
      .limit(page.limit + 1),
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(partners)
          .where(where),
  ]);
  const counts = await channelCounts(
    db,
    orgId,
    found.slice(0, page.limit).map((row) => row.id),
  );
  return {
    rows: found.map((row) => ({ ...row, channelCount: counts.get(row.id) ?? 0 })),
    total: totals?.[0]?.n,
  };
}
