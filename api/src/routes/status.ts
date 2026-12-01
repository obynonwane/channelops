import { Hono } from 'hono';
import { getDb } from '../database.js';
import {
  getDailyUptimeAcrossOrgs,
  getUptimeAggregateAcrossOrgs,
  listMonitorsAcrossOrgs,
  listRecentFailuresAcrossOrgs,
} from '../repositories/platform-status.js';

export const statusRoute = new Hono();

// GET /api/status — public real-time status data
statusRoute.get('/', async (c) => {
  const db = getDb();
  const since90 = new Date(Date.now() - 90 * 24 * 3600 * 1000);
  const since24 = new Date(Date.now() - 24 * 3600 * 1000);

  // Aggregate results across all monitors for the last 90 days
  const agg = await getUptimeAggregateAcrossOrgs(db, since90);

  const total = agg?.total ?? 0;
  const up = agg?.up ?? 0;
  const uptime = total > 0 ? ((up / total) * 100).toFixed(2) : '100.00';
  const avgMs = agg?.avgMs ?? 0;

  // Recent failures (last 24h) = potential incidents
  const recentFailures = await listRecentFailuresAcrossOrgs(db, since24);

  // Per-monitor current status (most recent result per monitor)
  const monitors = await listMonitorsAcrossOrgs(db);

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
statusRoute.get('/history', async (c) => {
  const days = Math.min(parseInt(c.req.query('days') ?? '90', 10), 90);
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const db = getDb();

  const rows = await getDailyUptimeAcrossOrgs(db, since);

  return c.json({ history: rows });
});
