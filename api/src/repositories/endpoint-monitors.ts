import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { endpointMonitorMaintenanceWindows, endpointMonitorResults, endpointMonitors } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewEndpointMonitor = Omit<typeof endpointMonitors.$inferInsert, 'orgId' | 'spaceId'>;
export type EndpointMonitorChanges = Partial<typeof endpointMonitors.$inferInsert>;

// Results and maintenance windows have no organisation column: callers check the monitor's organisation first
// (`getEndpointMonitor` in endpoint-monitor-mappings.ts).

export async function listEndpointMonitors(db: Db, orgId: string, spaceId: string) {
  return db.query.endpointMonitors.findMany({
    where: and(eq(endpointMonitors.orgId, orgId), eq(endpointMonitors.spaceId, spaceId)),
    orderBy: [desc(endpointMonitors.createdAt)],
  });
}

export async function createEndpointMonitor(db: Db, orgId: string, spaceId: string, values: NewEndpointMonitor) {
  const [monitor] = await db
    .insert(endpointMonitors)
    .values({ orgId, spaceId, ...values })
    .returning();
  return monitor;
}

export async function updateEndpointMonitor(db: Db, orgId: string, id: string, changes: EndpointMonitorChanges) {
  const [updated] = await db
    .update(endpointMonitors)
    .set(changes)
    .where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteEndpointMonitor(db: Db, orgId: string, id: string) {
  await db.delete(endpointMonitors).where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)));
}

export async function setEndpointMonitorPaused(db: Db, orgId: string, id: string, paused: boolean) {
  await db
    .update(endpointMonitors)
    .set({ paused })
    .where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)));
}

export async function listRecentMonitorResults(db: Db, monitorId: string, limit: number) {
  return db.query.endpointMonitorResults.findMany({
    where: eq(endpointMonitorResults.monitorId, monitorId),
    orderBy: [desc(endpointMonitorResults.checkedAt)],
    limit,
  });
}

export async function listMonitorResultsSince(db: Db, monitorId: string, since: Date) {
  return db.query.endpointMonitorResults.findMany({
    where: and(eq(endpointMonitorResults.monitorId, monitorId), gte(endpointMonitorResults.checkedAt, since)),
    orderBy: [endpointMonitorResults.checkedAt],
  });
}

/** Per-day checks, up count and average response time since `since`. */
export async function getMonitorDailyUptime(db: Db, monitorId: string, since: Date) {
  return db
    .select({
      day: sql<string>`DATE(checked_at AT TIME ZONE 'UTC')`,
      total: sql<number>`COUNT(*)::int`,
      upCount: sql<number>`SUM(CASE WHEN is_up THEN 1 ELSE 0 END)::int`,
      avgResponseMs: sql<number>`ROUND(AVG(response_time_ms))::int`,
    })
    .from(endpointMonitorResults)
    .where(and(eq(endpointMonitorResults.monitorId, monitorId), gte(endpointMonitorResults.checkedAt, since)))
    .groupBy(sql`DATE(checked_at AT TIME ZONE 'UTC')`)
    .orderBy(sql`DATE(checked_at AT TIME ZONE 'UTC')`);
}

export async function listMaintenanceWindows(db: Db, monitorId: string) {
  return db.query.endpointMonitorMaintenanceWindows.findMany({
    where: eq(endpointMonitorMaintenanceWindows.monitorId, monitorId),
    orderBy: [desc(endpointMonitorMaintenanceWindows.startsAt)],
  });
}

export async function createMaintenanceWindow(
  db: Db,
  data: { monitorId: string; label?: string; startsAt: Date; endsAt: Date; createdBy: string },
) {
  const [window] = await db
    .insert(endpointMonitorMaintenanceWindows)
    .values({
      monitorId: data.monitorId,
      ...(data.label && { label: data.label }),
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      createdBy: data.createdBy,
    })
    .returning();
  return window;
}

export async function getMaintenanceWindow(db: Db, monitorId: string, windowId: string) {
  return db.query.endpointMonitorMaintenanceWindows.findFirst({
    where: and(
      eq(endpointMonitorMaintenanceWindows.id, windowId),
      eq(endpointMonitorMaintenanceWindows.monitorId, monitorId),
    ),
  });
}

export async function deleteMaintenanceWindow(db: Db, monitorId: string, windowId: string) {
  await db
    .delete(endpointMonitorMaintenanceWindows)
    .where(
      and(
        eq(endpointMonitorMaintenanceWindows.id, windowId),
        eq(endpointMonitorMaintenanceWindows.monitorId, monitorId),
      ),
    );
}
