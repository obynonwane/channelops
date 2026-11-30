import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc, gte, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { endpointMonitors, endpointMonitorResults, endpointMonitorMaintenanceWindows, users } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const endpointMonitorsRoute = new Hono<HonoEnv>();

const createMonitorSchema = z.object({
  name: z.string().min(1).max(100),
  url: z.string().url(),
  method: z.enum(['GET', 'HEAD', 'POST']).default('GET'),
  intervalSeconds: z.number().int().min(30).max(3600).default(60),
  timeoutMs: z.number().int().min(1000).max(30000).default(5000),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
  alertContacts: z.array(z.string().email()).optional(),
  alertOnRecovery: z.boolean().default(true),
  failThreshold: z.number().int().min(1).max(10).default(2),
  alertCooldownMinutes: z.number().int().min(1).max(1440).default(240),
  // Check condition
  checkType: z.enum(['status_code', 'body_contains', 'json_field', 'response_time']).default('status_code'),
  checkBodyContains: z.string().optional(),
  checkJsonPath: z.string().optional(),
  checkJsonOperator: z.enum(['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'contains']).optional(),
  checkJsonValue: z.string().optional(),
  checkResponseTimeMs: z.number().int().min(100).max(60000).optional(),
  // Auth
  authType: z.enum(['none', 'bearer', 'api_key', 'basic', 'query']).default('none'),
  authHeaderName: z.string().optional(),
  authHeaderValue: z.string().optional(),
  authUsername: z.string().optional(),
  authPassword: z.string().optional(),
  authQueryParam: z.string().optional(),
  authQueryValue: z.string().optional(),
  // Alert routing
  alertChannelIds: z.array(z.string().uuid()).optional(),
  partnerId: z.string().uuid().optional(),
});

const updateMonitorSchema = createMonitorSchema.partial();

const maintenanceWindowSchema = z.object({
  label: z.string().max(200).optional(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
});

// ── List monitors ────────────────────────────────────────────────────────────
endpointMonitorsRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const monitors = await db.query.endpointMonitors.findMany({
    where: eq(endpointMonitors.orgId, orgId),
    orderBy: [desc(endpointMonitors.createdAt)],
  });
  return c.json({ monitors });
});

// ── Create monitor ───────────────────────────────────────────────────────────
endpointMonitorsRoute.post('/', orgContext, zValidator('json', createMonitorSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const [monitor] = await db
    .insert(endpointMonitors)
    .values({
      orgId,
      name: body.name,
      url: body.url,
      method: body.method,
      intervalSeconds: body.intervalSeconds,
      timeoutMs: body.timeoutMs,
      expectedStatus: body.expectedStatus,
      ...(body.headers && { headers: body.headers }),
      ...(body.body !== undefined && { body: body.body }),
      ...(body.alertContacts && { alertContacts: body.alertContacts }),
      alertOnRecovery: body.alertOnRecovery,
      failThreshold: body.failThreshold,
      alertCooldownMinutes: body.alertCooldownMinutes,
      checkType: body.checkType,
      ...(body.checkBodyContains && { checkBodyContains: body.checkBodyContains }),
      ...(body.checkJsonPath && { checkJsonPath: body.checkJsonPath }),
      ...(body.checkJsonOperator && { checkJsonOperator: body.checkJsonOperator }),
      ...(body.checkJsonValue && { checkJsonValue: body.checkJsonValue }),
      ...(body.checkResponseTimeMs && { checkResponseTimeMs: body.checkResponseTimeMs }),
      authType: body.authType,
      ...(body.authHeaderName && { authHeaderName: body.authHeaderName }),
      ...(body.authHeaderValue && { authHeaderValue: body.authHeaderValue }),
      ...(body.authUsername && { authUsername: body.authUsername }),
      ...(body.authPassword && { authPassword: body.authPassword }),
      ...(body.authQueryParam && { authQueryParam: body.authQueryParam }),
      ...(body.authQueryValue && { authQueryValue: body.authQueryValue }),
      ...(body.alertChannelIds && { alertChannelIds: body.alertChannelIds }),
      ...(body.partnerId && { partnerId: body.partnerId }),
    })
    .returning();

  return c.json({ monitor }, 201);
});

// ── Get monitor + last 100 results ───────────────────────────────────────────
endpointMonitorsRoute.get('/:id', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Not found' }, 404);

  const results = await db.query.endpointMonitorResults.findMany({
    where: eq(endpointMonitorResults.monitorId, id),
    orderBy: [desc(endpointMonitorResults.checkedAt)],
    limit: 100,
  });

  const windows = await db.query.endpointMonitorMaintenanceWindows.findMany({
    where: eq(endpointMonitorMaintenanceWindows.monitorId, id),
    orderBy: [desc(endpointMonitorMaintenanceWindows.startsAt)],
  });

  return c.json({ monitor, results, maintenanceWindows: windows });
});

// ── Update monitor ───────────────────────────────────────────────────────────
endpointMonitorsRoute.patch('/:id', orgContext, zValidator('json', updateMonitorSchema), async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const [updated] = await db
    .update(endpointMonitors)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.url !== undefined && { url: body.url }),
      ...(body.method !== undefined && { method: body.method }),
      ...(body.intervalSeconds !== undefined && { intervalSeconds: body.intervalSeconds }),
      ...(body.timeoutMs !== undefined && { timeoutMs: body.timeoutMs }),
      ...(body.expectedStatus !== undefined && { expectedStatus: body.expectedStatus }),
      ...(body.headers !== undefined && { headers: body.headers }),
      ...(body.body !== undefined && { body: body.body }),
      ...(body.alertContacts !== undefined && { alertContacts: body.alertContacts }),
      ...(body.alertOnRecovery !== undefined && { alertOnRecovery: body.alertOnRecovery }),
      ...(body.failThreshold !== undefined && { failThreshold: body.failThreshold }),
    })
    .where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)))
    .returning();

  return c.json({ monitor: updated });
});

// ── Delete monitor ───────────────────────────────────────────────────────────
endpointMonitorsRoute.delete('/:id', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const existing = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await db.delete(endpointMonitors).where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)));
  return c.json({ ok: true });
});

// ── Pause ────────────────────────────────────────────────────────────────────
endpointMonitorsRoute.post('/:id/pause', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const existing = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await db
    .update(endpointMonitors)
    .set({ paused: true })
    .where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)));

  return c.json({ ok: true, paused: true });
});

// ── Resume ───────────────────────────────────────────────────────────────────
endpointMonitorsRoute.post('/:id/resume', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const existing = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await db
    .update(endpointMonitors)
    .set({ paused: false })
    .where(and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)));

  return c.json({ ok: true, paused: false });
});

// ── 90-day uptime history (grouped by day) ───────────────────────────────────
endpointMonitorsRoute.get('/:id/history', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Not found' }, 404);

  const since = new Date();
  since.setDate(since.getDate() - 90);

  const rows = await db
    .select({
      day: sql<string>`DATE(checked_at AT TIME ZONE 'UTC')`,
      total: sql<number>`COUNT(*)::int`,
      upCount: sql<number>`SUM(CASE WHEN is_up THEN 1 ELSE 0 END)::int`,
      avgResponseMs: sql<number>`ROUND(AVG(response_time_ms))::int`,
    })
    .from(endpointMonitorResults)
    .where(and(eq(endpointMonitorResults.monitorId, id), gte(endpointMonitorResults.checkedAt, since)))
    .groupBy(sql`DATE(checked_at AT TIME ZONE 'UTC')`)
    .orderBy(sql`DATE(checked_at AT TIME ZONE 'UTC')`);

  const history = rows.map((r) => ({
    day: r.day,
    uptimePct: r.total > 0 ? Math.round((r.upCount / r.total) * 1000) / 10 : null,
    avgResponseMs: r.avgResponseMs,
    totalChecks: r.total,
  }));

  return c.json({ history });
});

// ── Incidents (down periods) ─────────────────────────────────────────────────
endpointMonitorsRoute.get('/:id/incidents', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Not found' }, 404);

  // Pull results ordered chronologically, find contiguous down runs
  const since = new Date();
  since.setDate(since.getDate() - 90);

  const results = await db.query.endpointMonitorResults.findMany({
    where: and(eq(endpointMonitorResults.monitorId, id), gte(endpointMonitorResults.checkedAt, since)),
    orderBy: [endpointMonitorResults.checkedAt],
  });

  type Incident = { start: Date; end: Date | null; durationMs: number | null };
  const incidents: Incident[] = [];
  let incidentStart: Date | null = null;

  for (const r of results) {
    if (!r.isUp && incidentStart === null) {
      incidentStart = r.checkedAt;
    } else if (r.isUp && incidentStart !== null) {
      incidents.push({
        start: incidentStart,
        end: r.checkedAt,
        durationMs: r.checkedAt.getTime() - incidentStart.getTime(),
      });
      incidentStart = null;
    }
  }
  // open incident
  if (incidentStart !== null) {
    incidents.push({ start: incidentStart, end: null, durationMs: null });
  }

  return c.json({ incidents: incidents.reverse() });
});

// ── Maintenance windows ───────────────────────────────────────────────────────
endpointMonitorsRoute.post('/:id/maintenance', orgContext, zValidator('json', maintenanceWindowSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { id } = c.req.param();
  const body = c.req.valid('json');
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Not found' }, 404);

  if (new Date(body.endsAt) <= new Date(body.startsAt)) {
    return c.json({ error: 'ends_at must be after starts_at' }, 400);
  }

  const [window] = await db
    .insert(endpointMonitorMaintenanceWindows)
    .values({
      monitorId: id,
      ...(body.label && { label: body.label }),
      startsAt: new Date(body.startsAt),
      endsAt: new Date(body.endsAt),
      createdBy: userId,
    })
    .returning();

  return c.json({ window }, 201);
});

endpointMonitorsRoute.delete('/:id/maintenance/:windowId', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id, windowId } = c.req.param();
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Not found' }, 404);

  const existing = await db.query.endpointMonitorMaintenanceWindows.findFirst({
    where: and(eq(endpointMonitorMaintenanceWindows.id, windowId), eq(endpointMonitorMaintenanceWindows.monitorId, id)),
  });
  if (!existing) return c.json({ error: 'Maintenance window not found' }, 404);

  await db.delete(endpointMonitorMaintenanceWindows).where(eq(endpointMonitorMaintenanceWindows.id, windowId));

  return c.json({ ok: true });
});

// ── Test (immediate single check) ────────────────────────────────────────────
endpointMonitorsRoute.post('/:id/test', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const { id } = c.req.param();
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, id), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Not found' }, 404);

  // Build headers with auth
  const baseHeaders = (monitor.headers as Record<string, string> | null) ?? {};
  const reqHeaders: Record<string, string> = { ...baseHeaders };
  let finalUrl = monitor.url;

  if (monitor.authType === 'bearer' && monitor.authHeaderValue) {
    reqHeaders['Authorization'] = `Bearer ${monitor.authHeaderValue}`;
  } else if (monitor.authType === 'api_key' && monitor.authHeaderName && monitor.authHeaderValue) {
    reqHeaders[monitor.authHeaderName] = monitor.authHeaderValue;
  } else if (monitor.authType === 'basic' && monitor.authUsername && monitor.authPassword) {
    const encoded = Buffer.from(`${monitor.authUsername}:${monitor.authPassword}`).toString('base64');
    reqHeaders['Authorization'] = `Basic ${encoded}`;
  } else if (monitor.authType === 'query' && monitor.authQueryParam && monitor.authQueryValue) {
    finalUrl +=
      (monitor.url.includes('?') ? '&' : '?') +
      `${monitor.authQueryParam}=${encodeURIComponent(monitor.authQueryValue)}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), monitor.timeoutMs);
  const start = Date.now();

  let statusCode: number | null = null;
  let isUp = false;
  let error: string | null = null;
  let responseTimeMs = 0;
  let responseBody = '';
  let detectedFormat = 'unknown';
  const checkResults: Array<{ label: string; pass: boolean; detail: string }> = [];

  try {
    const res = await fetch(finalUrl, {
      method: monitor.method,
      headers: reqHeaders,
      ...(monitor.body && monitor.method === 'POST' && { body: monitor.body }),
      signal: controller.signal,
    });
    responseTimeMs = Date.now() - start;
    statusCode = res.status;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) detectedFormat = 'JSON';
    else if (contentType.includes('xml')) detectedFormat = 'XML';
    else if (contentType.includes('text/')) detectedFormat = 'text';
    try {
      responseBody = await res.text();
    } catch {
      responseBody = '';
    }

    // Evaluate each check
    const statusOk = statusCode === monitor.expectedStatus;
    checkResults.push({
      label: `HTTP status (expected ${monitor.expectedStatus})`,
      pass: statusOk,
      detail: `Got ${statusCode}`,
    });

    if (monitor.checkType === 'body_contains' && monitor.checkBodyContains) {
      const pass = responseBody.includes(monitor.checkBodyContains);
      checkResults.push({
        label: `Body contains "${monitor.checkBodyContains}"`,
        pass,
        detail: pass ? 'Found' : 'Not found',
      });
    }

    if (monitor.checkType === 'json_field' && monitor.checkJsonPath && monitor.checkJsonValue) {
      try {
        const parsed = JSON.parse(responseBody) as unknown;
        const parts = monitor.checkJsonPath.split('.');
        let cur: unknown = parsed;
        for (const part of parts) {
          cur = (cur as Record<string, unknown>)[part];
        }
        const actual = String(cur ?? '');
        const op = monitor.checkJsonOperator ?? 'eq';
        const pass =
          op === 'eq'
            ? actual === monitor.checkJsonValue
            : op === 'gt'
              ? parseFloat(actual) > parseFloat(monitor.checkJsonValue)
              : op === 'lt'
                ? parseFloat(actual) < parseFloat(monitor.checkJsonValue)
                : op === 'contains'
                  ? actual.includes(monitor.checkJsonValue)
                  : actual !== monitor.checkJsonValue;
        checkResults.push({
          label: `${monitor.checkJsonPath} ${op} ${monitor.checkJsonValue}`,
          pass,
          detail: `Got: ${actual}`,
        });
      } catch {
        checkResults.push({
          label: `JSON field: ${monitor.checkJsonPath}`,
          pass: false,
          detail: 'Response is not valid JSON',
        });
      }
    }

    if (monitor.checkType === 'response_time' && monitor.checkResponseTimeMs) {
      const pass = responseTimeMs <= monitor.checkResponseTimeMs;
      checkResults.push({
        label: `Response time < ${monitor.checkResponseTimeMs}ms`,
        pass,
        detail: `${responseTimeMs}ms`,
      });
    }

    isUp = checkResults.every((r) => r.pass);
  } catch (err) {
    responseTimeMs = Date.now() - start;
    error = err instanceof Error ? err.message : String(err);
    isUp = false;
    checkResults.push({ label: 'HTTP request', pass: false, detail: error });
  } finally {
    clearTimeout(timer);
  }

  return c.json({
    isUp,
    statusCode,
    responseTimeMs,
    detectedFormat,
    responseBodyPreview: responseBody.slice(0, 4096),
    checkResults,
    ...(error && { error }),
  });
});
