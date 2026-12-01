import { and, desc, eq } from 'drizzle-orm';
import { scheduledReports } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewScheduledReport = Omit<typeof scheduledReports.$inferInsert, 'orgId'>;
export type ScheduledReportChanges = Partial<typeof scheduledReports.$inferSelect>;

export async function listScheduledReports(db: Db, orgId: string, spaceId?: string) {
  return db
    .select()
    .from(scheduledReports)
    .where(and(eq(scheduledReports.orgId, orgId), ...(spaceId ? [eq(scheduledReports.spaceId, spaceId)] : [])))
    .orderBy(desc(scheduledReports.createdAt));
}

export async function createScheduledReport(db: Db, orgId: string, data: NewScheduledReport) {
  const [row] = await db
    .insert(scheduledReports)
    .values({ orgId, ...data })
    .returning();
  return row;
}

export async function getScheduledReport(db: Db, orgId: string, id: string) {
  return db.query.scheduledReports.findFirst({
    where: and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)),
  });
}

export async function updateScheduledReport(db: Db, orgId: string, id: string, changes: ScheduledReportChanges) {
  const [updated] = await db
    .update(scheduledReports)
    .set(changes)
    .where(and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteScheduledReport(db: Db, orgId: string, id: string) {
  await db.delete(scheduledReports).where(and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)));
}
