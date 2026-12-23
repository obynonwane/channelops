import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { orgs, trialEvents, users } from '../../db/index.js';
import type { Db } from '../../db/index.js';
import { escapeLike, firstPageTotal, type PageCursor } from '../../lib/paging.js';

// Staff queries: the admin panel works across every organisation. Only admin-authenticated routes import this file.

type Page = { limit: number; after?: PageCursor | undefined };

/** Newest organisation first; the search matches the name or the slug. */
export async function listOrgsForStaffPage(db: Db, page: Page & { search?: string | undefined }) {
  const like = page.search ? `%${escapeLike(page.search)}%` : undefined;
  const match = like ? or(ilike(orgs.name, like), ilike(orgs.slug, like)) : undefined;
  const after = page.after
    ? sql`(${orgs.createdAt}, ${orgs.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({
        id: orgs.id,
        slug: orgs.slug,
        name: orgs.name,
        plan: orgs.plan,
        trialEndsAt: orgs.trialEndsAt,
        emergencyStopActive: orgs.emergencyStopActive,
        suspendedAt: orgs.suspendedAt,
        suspendedReason: orgs.suspendedReason,
        createdAt: orgs.createdAt,
        sortKey: sql<string>`${orgs.createdAt}::text`,
      })
      .from(orgs)
      .where(and(match, after))
      .orderBy(desc(orgs.createdAt), desc(orgs.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(orgs)
        .where(match),
    ),
  ]);
  return { rows, total };
}

export async function getOrgForStaff(db: Db, id: string) {
  return db.query.orgs.findFirst({ where: eq(orgs.id, id) });
}

/** The people of one organisation, oldest first. */
export async function listOrgMembersForStaffPage(db: Db, orgId: string, page: Page) {
  const after = page.after
    ? sql`(${users.createdAt}, ${users.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        orgRole: users.orgRole,
        createdAt: users.createdAt,
        sortKey: sql<string>`${users.createdAt}::text`,
      })
      .from(users)
      .where(and(eq(users.orgId, orgId), after))
      .orderBy(asc(users.createdAt), asc(users.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.orgId, orgId)),
    ),
  ]);
  return { rows, total };
}

export async function countOrgMembersForStaff(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.orgId, orgId));
  return row?.n ?? 0;
}

export async function updateOrgForStaff(db: Db, id: string, updates: Record<string, unknown>) {
  const [row] = await db.update(orgs).set(updates).where(eq(orgs.id, id)).returning();
  return row;
}

export async function getOrgTrialSummary(db: Db, id: string) {
  return db.query.orgs.findFirst({
    where: eq(orgs.id, id),
    columns: { id: true, name: true, plan: true, trialEndsAt: true },
  });
}

export async function listTrialEventsForOrg(db: Db, orgId: string, limit: number) {
  return db
    .select()
    .from(trialEvents)
    .where(eq(trialEvents.orgId, orgId))
    .orderBy(desc(trialEvents.createdAt))
    .limit(limit);
}

export async function recordTrialEvent(db: Db, values: typeof trialEvents.$inferInsert) {
  await db.insert(trialEvents).values(values);
}

const staffUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  orgId: users.orgId,
  orgRole: users.orgRole,
  createdAt: users.createdAt,
};

/** Newest person first, across every organisation; the email and name filters match part of the text. */
export async function listUsersForStaffPage(
  db: Db,
  page: Page & { email?: string | undefined; name?: string | undefined },
) {
  const match = and(
    page.email ? ilike(users.email, `%${escapeLike(page.email)}%`) : undefined,
    page.name ? ilike(users.name, `%${escapeLike(page.name)}%`) : undefined,
  );
  const after = page.after
    ? sql`(${users.createdAt}, ${users.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ ...staffUserColumns, sortKey: sql<string>`${users.createdAt}::text` })
      .from(users)
      .where(and(match, after))
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(users)
        .where(match),
    ),
  ]);
  return { rows, total };
}

export async function getPlatformStatsForStaff(db: Db) {
  const [orgStats] = await db
    .select({
      total: count(),
      paid: sql<number>`count(*) filter (where plan != 'trial')`,
      trial: sql<number>`count(*) filter (where plan = 'trial')`,
      suspended: sql<number>`count(*) filter (where suspended_at is not null)`,
      emergency: sql<number>`count(*) filter (where emergency_stop_active = true)`,
    })
    .from(orgs);
  const planCounts = await db.select({ plan: orgs.plan, count: count() }).from(orgs).groupBy(orgs.plan);
  const [userStats] = await db.select({ total: count() }).from(users);
  const recentOrgs = await db
    .select({ id: orgs.id, name: orgs.name, plan: orgs.plan, createdAt: orgs.createdAt })
    .from(orgs)
    .orderBy(desc(orgs.createdAt))
    .limit(5);
  const recentTrialEvents = await db
    .select({
      id: trialEvents.id,
      orgId: trialEvents.orgId,
      eventType: trialEvents.eventType,
      daysAdded: trialEvents.daysAdded,
      actorRole: trialEvents.actorRole,
      reason: trialEvents.reason,
      createdAt: trialEvents.createdAt,
    })
    .from(trialEvents)
    .orderBy(desc(trialEvents.createdAt))
    .limit(10);
  return { orgStats, planCounts, userTotal: userStats?.total ?? 0, recentOrgs, recentTrialEvents };
}
