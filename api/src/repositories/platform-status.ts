import { and, eq, gte, sql } from 'drizzle-orm';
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

export async function countRecentFailuresAcrossOrgs(db: Db, since: Date) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(endpointMonitorResults)
    .where(and(gte(endpointMonitorResults.checkedAt, since), eq(endpointMonitorResults.isUp, false)));
  return row?.count ?? 0;
}

export async function countMonitorsAcrossOrgs(db: Db) {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(endpointMonitors);
  return row?.count ?? 0;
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
