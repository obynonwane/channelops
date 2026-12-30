import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { featureFlags, orgFeatureOverrides, orgOverrideHistory } from '../../db/index.js';
import type { Db } from '../../db/index.js';
import { firstPageTotal, type PageCursor } from '../../lib/paging.js';

// Staff queries: flags are set per plan tier by staff, and overridden per organisation. Only admin-authenticated routes import this file.

export async function listFeatureFlags(db: Db) {
  return db.select().from(featureFlags).orderBy(featureFlags.flag, featureFlags.tier);
}

export async function getFeatureFlag(db: Db, flag: string, tier: string) {
  return db.query.featureFlags.findFirst({ where: and(eq(featureFlags.flag, flag), eq(featureFlags.tier, tier)) });
}

export async function setFeatureFlag(db: Db, flag: string, tier: string, enabled: boolean, updatedBy: string) {
  const [row] = await db
    .update(featureFlags)
    .set({ enabled, updatedBy, updatedAt: new Date() })
    .where(and(eq(featureFlags.flag, flag), eq(featureFlags.tier, tier)))
    .returning();
  return row;
}

export async function listOrgFeatureOverrides(db: Db, orgId: string) {
  return db.select().from(orgFeatureOverrides).where(eq(orgFeatureOverrides.orgId, orgId));
}

/** Creates the override, or replaces the existing one for the same organisation and flag. */
export async function upsertOrgFeatureOverride(
  db: Db,
  values: { orgId: string; flag: string; enabled: boolean; reason: string; actorEmail: string; expiresAt?: Date },
) {
  const existing = await db.query.orgFeatureOverrides.findFirst({
    where: and(eq(orgFeatureOverrides.orgId, values.orgId), eq(orgFeatureOverrides.flag, values.flag)),
  });
  if (existing) {
    const [row] = await db
      .update(orgFeatureOverrides)
      .set(values)
      .where(eq(orgFeatureOverrides.id, existing.id))
      .returning();
    return row;
  }
  const [row] = await db.insert(orgFeatureOverrides).values(values).returning();
  return row;
}

export async function deleteOrgFeatureOverride(db: Db, orgId: string, flag: string) {
  await db
    .delete(orgFeatureOverrides)
    .where(and(eq(orgFeatureOverrides.orgId, orgId), eq(orgFeatureOverrides.flag, flag)));
}

/** Newest change first, a page at a time. */
export async function listOrgOverrideHistoryPage(
  db: Db,
  orgId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const match = eq(orgOverrideHistory.orgId, orgId);
  const after = page.after
    ? sql`(${orgOverrideHistory.createdAt}, ${orgOverrideHistory.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ ...getTableColumns(orgOverrideHistory), sortKey: sql<string>`${orgOverrideHistory.createdAt}::text` })
      .from(orgOverrideHistory)
      .where(and(match, after))
      .orderBy(desc(orgOverrideHistory.createdAt), desc(orgOverrideHistory.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(orgOverrideHistory)
        .where(match),
    ),
  ]);
  return { rows, total };
}
