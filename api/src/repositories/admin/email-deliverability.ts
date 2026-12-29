import { and, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { emailBounces, emailDailySends, emailDeliverabilityAlerts, orgs, type Db } from '../../db/index.js';
import type { Tx } from '../credit-wallets.js';

export async function sendsSince(db: Db, day: string) {
  return db
    .select({ orgId: emailDailySends.orgId, sends: sql<number>`sum(${emailDailySends.sent})::int` })
    .from(emailDailySends)
    .where(gte(emailDailySends.day, day))
    .groupBy(emailDailySends.orgId);
}

export async function eventsSince(db: Db, since: Date) {
  return db
    .select({ orgId: emailBounces.orgId, type: emailBounces.bounceType, n: sql<number>`count(*)::int` })
    .from(emailBounces)
    .where(and(gte(emailBounces.createdAt, since), inArray(emailBounces.bounceType, ['hard', 'complaint'])))
    .groupBy(emailBounces.orgId, emailBounces.bounceType);
}

export async function openAlerts(db: Db) {
  return db
    .select()
    .from(emailDeliverabilityAlerts)
    .where(isNull(emailDeliverabilityAlerts.resolvedAt))
    .orderBy(emailDeliverabilityAlerts.createdAt);
}

export async function pausedOrgs(db: Db) {
  return db
    .select({ id: orgs.id, name: orgs.name, pausedAt: orgs.emailPausedAt, reason: orgs.emailPausedReason })
    .from(orgs)
    .where(isNotNull(orgs.emailPausedAt));
}

export async function orgNames(db: Db, ids: string[]) {
  if (ids.length === 0) return [];
  return db.select({ id: orgs.id, name: orgs.name }).from(orgs).where(inArray(orgs.id, ids));
}

export async function findOrgPause(db: Db, orgId: string) {
  return db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { id: true, emailPausedAt: true, emailPausedReason: true },
  });
}

export async function setOrgPause(tx: Tx, orgId: string, pause: { at: Date; reason: string } | null) {
  await tx
    .update(orgs)
    .set({ emailPausedAt: pause?.at ?? null, emailPausedReason: pause?.reason ?? null })
    .where(eq(orgs.id, orgId));
}

export async function resolveOrgPauseAlerts(tx: Tx, orgId: string) {
  await tx
    .update(emailDeliverabilityAlerts)
    .set({ resolvedAt: new Date() })
    .where(
      and(
        eq(emailDeliverabilityAlerts.orgId, orgId),
        eq(emailDeliverabilityAlerts.level, 'pause'),
        isNull(emailDeliverabilityAlerts.resolvedAt),
      ),
    );
}
