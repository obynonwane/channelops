import { Hono } from 'hono';
import { desc, gte, sql, and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { endpointMonitors, endpointMonitorResults } from '../db/index.js';

export const statusRoute = new Hono();

// GET /api/status — public real-time status data
statusRoute.get('/', async c => {
  const db = getDb();
  const since90 = new Date(Date.now() - 90 * 24 * 3600 * 1000);
  const since24 = new Date(Date.now() - 24 * 3600 * 1000);

  // Aggregate results across all monitors for the last 90 days
  const [agg] = await db
    .select({
      total:   sql<number>`count(*)::int`,
      up:      sql<number>`count(*) filter (where ${endpointMonitorResults.isUp})::int`,
      avgMs:   sql<number>`round(avg(${endpointMonitorResults.responseTimeMs}))::int`,
    })
    .from(endpointMonitorResults)
    .where(gte(endpointMonitorResults.checkedAt, since90));

  const total = agg?.total ?? 0;
  const up    = agg?.up ?? 0;
  const uptime = total > 0 ? ((up / total) * 100).toFixed(2) : '100.00';
  const avgMs  = agg?.avgMs ?? 0;

  // Recent failures (last 24h) = potential incidents
  const recentFailures = await db
    .select({
      monitorId:    endpointMonitorResults.monitorId,
      checkedAt:    endpointMonitorResults.checkedAt,
      statusCode:   endpointMonitorResults.statusCode,
      error:        endpointMonitorResults.error,
      responseTimeMs: endpointMonitorResults.responseTimeMs,
    })
    .from(endpointMonitorResults)
    .where(and(
      gte(endpointMonitorResults.checkedAt, since24),
      eq(endpointMonitorResults.isUp, false),
    ))
    .orderBy(desc(endpointMonitorResults.checkedAt))
    .limit(20);

  // Per-monitor current status (most recent result per monitor)
  const monitors = await db
    .select({
      id:   endpointMonitors.id,
      name: endpointMonitors.name,
      url:  endpointMonitors.url,
    })
    .from(endpointMonitors)
    .limit(50);

  return c.json({
    uptime: `${uptime}%`,
    avgResponseMs: avgMs,
    checksTotal: total,
    checksUp: up,
    recentFailures,
    monitorCount: monitors.length,
    generatedAt: new Date().toISOString(),
  });
});

// GET /api/status/history?days=90 — per-day up/down for the history grid
statusRoute.get('/history', async c => {
  const days = Math.min(parseInt(c.req.query('days') ?? '90', 10), 90);
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const db = getDb();

  const rows = await db
    .select({
      day:   sql<string>`date_trunc('day', ${endpointMonitorResults.checkedAt})::date::text`,
      total: sql<number>`count(*)::int`,
      up:    sql<number>`count(*) filter (where ${endpointMonitorResults.isUp})::int`,
    })
    .from(endpointMonitorResults)
    .where(gte(endpointMonitorResults.checkedAt, since))
    .groupBy(sql`date_trunc('day', ${endpointMonitorResults.checkedAt})`)
    .orderBy(sql`date_trunc('day', ${endpointMonitorResults.checkedAt})`);

  return c.json({ history: rows });
});
