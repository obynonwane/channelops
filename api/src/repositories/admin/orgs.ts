import { count, desc, eq, ilike, sql } from 'drizzle-orm';
import { orgs, planConfigs, trialEvents, users } from '../../db/index.js';
import type { Db } from '../../db/index.js';

// Staff queries: the admin panel works across every organisation. Only admin-authenticated routes import this file.

export async function listOrgsForStaff(db: Db, search?: string) {
  let query = db
    .select({
      id: orgs.id,
      slug: orgs.slug,
      name: orgs.name,
      plan: orgs.plan,
      trialEndsAt: orgs.trialEndsAt,
      emergencyStopActive: orgs.emergencyStopActive,
      suspendedAt: orgs.suspendedAt,
      suspendedReason: orgs.suspendedReason,
      stripeCustomerId: orgs.stripeCustomerId,
      createdAt: orgs.createdAt,
    })
    .from(orgs)
    .$dynamic();
  if (search) query = query.where(ilike(orgs.name, `%${search}%`));
  return query.orderBy(desc(orgs.createdAt));
}

export async function getOrgForStaff(db: Db, id: string) {
  return db.query.orgs.findFirst({ where: eq(orgs.id, id) });
}

export async function listOrgMembersForStaff(db: Db, orgId: string) {
  return db
    .select({ id: users.id, email: users.email, name: users.name, orgRole: users.orgRole, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.orgId, orgId));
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

export async function listPlanConfigs(db: Db) {
  return db.select().from(planConfigs);
}

export async function getPlanConfig(db: Db, plan: string) {
  return db.query.planConfigs.findFirst({ where: eq(planConfigs.plan, plan) });
}

export async function updatePlanConfig(db: Db, plan: string, updates: Record<string, unknown>) {
  const [row] = await db.update(planConfigs).set(updates).where(eq(planConfigs.plan, plan)).returning();
  return row;
}

const staffUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  orgId: users.orgId,
  orgRole: users.orgRole,
  createdAt: users.createdAt,
};

export async function searchUsersForStaff(db: Db, email?: string) {
  if (email) return db.select(staffUserColumns).from(users).where(eq(users.email, email));
  return db.select(staffUserColumns).from(users).orderBy(desc(users.createdAt)).limit(100);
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
