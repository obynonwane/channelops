import { and, count, desc, eq, gte } from 'drizzle-orm';
import {
  adminApprovalQueue,
  adminImpersonationSessions,
  announcements,
  blockList,
  deliveryLog,
  orgs,
  systemSettings,
  users,
} from '../../db/index.js';
import type { Db } from '../../db/index.js';

// Staff queries: deletion approvals, impersonation, system settings and moderation work across organisations.
// Only admin-authenticated routes import this file.

export async function queueOrgDeletion(
  db: Db,
  data: { requestedBy: string; orgId: string; orgName: string; reason: string; expiresAt: Date },
) {
  const [entry] = await db
    .insert(adminApprovalQueue)
    .values({
      requestedBy: data.requestedBy,
      actionType: 'org.delete',
      actionPayload: { orgId: data.orgId, orgName: data.orgName },
      reason: data.reason,
      orgId: data.orgId,
      orgName: data.orgName,
      expiresAt: data.expiresAt,
    })
    .returning();
  return entry;
}

export async function markOrgDeleting(db: Db, orgId: string, deleting: boolean) {
  await db
    .update(orgs)
    .set({ deleting, deletingAt: deleting ? new Date() : null })
    .where(eq(orgs.id, orgId));
}

export async function deleteOrgForStaff(db: Db, orgId: string) {
  await db.delete(orgs).where(eq(orgs.id, orgId));
}

export async function listApprovalQueue(db: Db, status?: string) {
  let query = db.select().from(adminApprovalQueue).$dynamic();
  if (status) query = query.where(eq(adminApprovalQueue.status, status));
  return query.orderBy(desc(adminApprovalQueue.createdAt)).limit(100);
}

export async function getApprovalEntry(db: Db, id: string) {
  return db.query.adminApprovalQueue.findFirst({ where: eq(adminApprovalQueue.id, id) });
}

export async function reviewApprovalEntry(
  db: Db,
  id: string,
  review: { status: 'approved' | 'rejected'; reviewedBy: string; reviewReason: string },
) {
  await db
    .update(adminApprovalQueue)
    .set({ ...review, reviewedAt: new Date() })
    .where(eq(adminApprovalQueue.id, id));
}

export async function findOrgOwner(db: Db, orgId: string) {
  return db.query.users.findFirst({ where: and(eq(users.orgId, orgId), eq(users.orgRole, 'org_owner')) });
}

export async function findAnyOrgMember(db: Db, orgId: string) {
  return db.query.users.findFirst({ where: eq(users.orgId, orgId) });
}

export async function getUserForStaff(db: Db, userId: string) {
  return db.query.users.findFirst({ where: eq(users.id, userId) });
}

export async function startImpersonation(
  db: Db,
  data: { token: string; adminEmail: string; orgId: string; targetUserId: string; reason: string; expiresAt: Date },
) {
  await db.insert(adminImpersonationSessions).values(data);
}

export async function endImpersonation(db: Db, token: string) {
  await db
    .update(adminImpersonationSessions)
    .set({ endedAt: new Date() })
    .where(eq(adminImpersonationSessions.token, token));
}

export async function listSystemSettings(db: Db) {
  return db.query.systemSettings.findMany({ orderBy: (t, { asc }) => [asc(t.key)] });
}

export async function getSystemSettingRow(db: Db, key: string) {
  return db.query.systemSettings.findFirst({ where: eq(systemSettings.key, key) });
}

export async function updateSystemSettingValue(db: Db, key: string, value: string, updatedBy: string) {
  await db.update(systemSettings).set({ value, updatedBy, updatedAt: new Date() }).where(eq(systemSettings.key, key));
}

export async function listRecentSuppressions(db: Db, since: Date) {
  return db
    .select({
      id: blockList.id,
      orgId: blockList.orgId,
      identifier: blockList.identifier,
      platform: blockList.platform,
      reason: blockList.reason,
      createdAt: blockList.createdAt,
    })
    .from(blockList)
    .where(gte(blockList.createdAt, since))
    .orderBy(desc(blockList.createdAt))
    .limit(200);
}

/** Deliveries per organisation since `since`. */
export async function countDeliveriesByOrgSince(db: Db, since: Date) {
  return db
    .select({ orgId: announcements.orgId, total: count() })
    .from(deliveryLog)
    .innerJoin(announcements, eq(deliveryLog.announcementId, announcements.id))
    .where(gte(deliveryLog.sentAt, since))
    .groupBy(announcements.orgId);
}

export async function deleteSuppression(db: Db, id: string): Promise<boolean> {
  const deleted = await db.delete(blockList).where(eq(blockList.id, id)).returning({ id: blockList.id });
  return deleted.length > 0;
}
