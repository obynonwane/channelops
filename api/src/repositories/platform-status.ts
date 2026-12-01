import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { endpointMonitorResults, endpointMonitors } from '../db/index.js';
import type { Db } from '../db/index.js';

// Cross-organisation by design: the public status page summarises every organisation's endpoint monitors together.

export async function getUptimeAggregateAcrossOrgs(db: Db, since: Date) {
  const [aggregate] = await db
    .select({
      total: sql<number>`count(*)::int`,
      up: sql<number>`count(*) filter (where ${endpointMonitorResults.isUp})::int`,
      avgMs: sql<number>`round(avg(${endpointMonitorResults.responseTimeMs}))::int`,
    })
    .from(endpointMonitorResults)
    .where(gte(endpointMonitorResults.checkedAt, since));
  return aggregate;
}

export async function listRecentFailuresAcrossOrgs(db: Db, since: Date) {
  return db
    .select({
      monitorId: endpointMonitorResults.monitorId,
      checkedAt: endpointMonitorResults.checkedAt,
      statusCode: endpointMonitorResults.statusCode,
      error: endpointMonitorResults.error,
      responseTimeMs: endpointMonitorResults.responseTimeMs,
    })
    .from(endpointMonitorResults)
    .where(and(gte(endpointMonitorResults.checkedAt, since), eq(endpointMonitorResults.isUp, false)))
    .orderBy(desc(endpointMonitorResults.checkedAt))
    .limit(20);
}

export async function listMonitorsAcrossOrgs(db: Db) {
  return db
    .select({ id: endpointMonitors.id, name: endpointMonitors.name, url: endpointMonitors.url })
    .from(endpointMonitors)
    .limit(50);
}

export async function getDailyUptimeAcrossOrgs(db: Db, since: Date) {
  return db
    .select({
      day: sql<string>`date_trunc('day', ${endpointMonitorResults.checkedAt})::date::text`,
      total: sql<number>`count(*)::int`,
      up: sql<number>`count(*) filter (where ${endpointMonitorResults.isUp})::int`,
    })
    .from(endpointMonitorResults)
    .where(gte(endpointMonitorResults.checkedAt, since))
    .groupBy(sql`date_trunc('day', ${endpointMonitorResults.checkedAt})`)
    .orderBy(sql`date_trunc('day', ${endpointMonitorResults.checkedAt})`);
}
