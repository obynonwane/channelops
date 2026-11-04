import { eq, and, lte, gte, desc } from 'drizzle-orm';
import {
  createDb,
  endpointMonitors,
  endpointMonitorResults,
  endpointMonitorMaintenanceWindows,
} from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { endpointDownEmail, endpointRecoveredEmail } from '../lib/email-templates.js';
import { evaluateMonitorRules } from './monitor-rules.js';

export interface EndpointMonitorJob {
  monitorId: string;
}

async function sendAlert(contacts: string[], subject: string, text: string, html?: string): Promise<void> {
  if (contacts.length === 0) return;
  try {
    await sendEmail({ to: contacts, subject, text, ...(html && { html }) });
  } catch {
    // non-fatal
  }
}

function resolveDotPath(obj: unknown, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    const arrMatch = part.match(/^(.+)\[(\d+)\]$/);
    if (arrMatch) {
      const key = arrMatch[1]!;
      const idx = parseInt(arrMatch[2]!, 10);
      cur = (cur as Record<string, unknown>)[key];
      if (Array.isArray(cur)) cur = cur[idx];
      else return undefined;
    } else {
      cur = (cur as Record<string, unknown>)[part];
    }
  }
  return cur;
}

function compareValue(actual: unknown, operator: string, expected: string): boolean {
  const actualStr = String(actual ?? '');
  const actualNum = parseFloat(actualStr);
  const expectedNum = parseFloat(expected);
  switch (operator) {
    case 'eq':       return actualStr === expected;
    case 'ne':       return actualStr !== expected;
    case 'contains': return actualStr.includes(expected);
    case 'gt':       return !isNaN(actualNum) && !isNaN(expectedNum) && actualNum > expectedNum;
    case 'lt':       return !isNaN(actualNum) && !isNaN(expectedNum) && actualNum < expectedNum;
    case 'gte':      return !isNaN(actualNum) && !isNaN(expectedNum) && actualNum >= expectedNum;
    case 'lte':      return !isNaN(actualNum) && !isNaN(expectedNum) && actualNum <= expectedNum;
    default:         return actualStr === expected;
  }
}

function buildRequestHeaders(monitor: {
  headers: unknown;
  authType: string;
  authHeaderName: string | null;
  authHeaderValue: string | null;
  authUsername: string | null;
  authPassword: string | null;
  authQueryParam: string | null;
  authQueryValue: string | null;
}): { headers: Record<string, string>; urlSuffix: string } {
  const base = (monitor.headers as Record<string, string> | null) ?? {};
  const headers = { ...base };
  let urlSuffix = '';

  switch (monitor.authType) {
    case 'bearer':
      if (monitor.authHeaderValue) headers['Authorization'] = `Bearer ${monitor.authHeaderValue}`;
      break;
    case 'api_key':
      if (monitor.authHeaderName && monitor.authHeaderValue)
        headers[monitor.authHeaderName] = monitor.authHeaderValue;
      break;
    case 'basic':
      if (monitor.authUsername && monitor.authPassword) {
        const encoded = Buffer.from(`${monitor.authUsername}:${monitor.authPassword}`).toString('base64');
        headers['Authorization'] = `Basic ${encoded}`;
      }
      break;
    case 'query':
      if (monitor.authQueryParam && monitor.authQueryValue)
        urlSuffix = `${monitor.authQueryParam}=${encodeURIComponent(monitor.authQueryValue)}`;
      break;
  }

  return { headers, urlSuffix };
}

function evaluateCheck(
  monitor: {
    checkType: string;
    expectedStatus: number;
    checkBodyContains: string | null;
    checkJsonPath: string | null;
    checkJsonOperator: string | null;
    checkJsonValue: string | null;
    checkResponseTimeMs: number | null;
  },
  statusCode: number,
  responseTimeMs: number,
  body: string,
): boolean {
  switch (monitor.checkType) {
    case 'status_code':
      return statusCode === monitor.expectedStatus;
    case 'body_contains':
      return monitor.checkBodyContains ? body.includes(monitor.checkBodyContains) : true;
    case 'json_field': {
      if (!monitor.checkJsonPath || !monitor.checkJsonValue) return true;
      try {
        const parsed = JSON.parse(body) as unknown;
        const value = resolveDotPath(parsed, monitor.checkJsonPath);
        return compareValue(value, monitor.checkJsonOperator ?? 'eq', monitor.checkJsonValue);
      } catch {
        return false;
      }
    }
    case 'response_time':
      return monitor.checkResponseTimeMs != null
        ? responseTimeMs <= monitor.checkResponseTimeMs
        : true;
    default:
      return statusCode === monitor.expectedStatus;
  }
}

export async function processEndpointMonitorCheck(data: EndpointMonitorJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { monitorId } = data;

  const monitor = await db.query.endpointMonitors.findFirst({
    where: eq(endpointMonitors.id, monitorId),
  });
  if (!monitor || monitor.paused) return;

  const now = new Date();

  // Skip during maintenance window
  const activeWindow = await db.query.endpointMonitorMaintenanceWindows.findFirst({
    where: and(
      eq(endpointMonitorMaintenanceWindows.monitorId, monitorId),
      lte(endpointMonitorMaintenanceWindows.startsAt, now),
      gte(endpointMonitorMaintenanceWindows.endsAt, now)
    ),
  });
  if (activeWindow) {
    await db.insert(endpointMonitorResults).values({ monitorId, isUp: true, resultType: 'maintenance' });
    return;
  }

  // Build request
  const { headers, urlSuffix } = buildRequestHeaders(monitor);
  let finalUrl = monitor.url;
  if (urlSuffix) {
    finalUrl += (monitor.url.includes('?') ? '&' : '?') + urlSuffix;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), monitor.timeoutMs);
  const start = Date.now();

  let statusCode: number | null = null;
  let isUp = false;
  let error: string | null = null;
  let responseTimeMs = 0;
  let responseBody = '';

  try {
    const res = await fetch(finalUrl, {
      method: monitor.method,
      headers,
      ...(monitor.body && monitor.method === 'POST' && { body: monitor.body }),
      signal: controller.signal,
    });
    responseTimeMs = Date.now() - start;
    statusCode = res.status;
    try { responseBody = await res.text(); } catch { responseBody = ''; }
    isUp = evaluateCheck(monitor, statusCode, responseTimeMs, responseBody);
  } catch (err) {
    responseTimeMs = Date.now() - start;
    error = err instanceof Error ? err.message : String(err);
    isUp = false;
  } finally {
    clearTimeout(timer);
  }

  await db.insert(endpointMonitorResults).values({
    monitorId,
    ...(statusCode !== null && { statusCode }),
    responseTimeMs,
    isUp,
    ...(error && { error }),
    resultType: 'check',
  });

  const prevResult = await db.query.endpointMonitorResults.findFirst({
    where: and(
      eq(endpointMonitorResults.monitorId, monitorId),
      eq(endpointMonitorResults.resultType, 'check')
    ),
    orderBy: [desc(endpointMonitorResults.checkedAt)],
    offset: 1,
  });

  const wasUp = prevResult?.isUp ?? true;
  const alertContacts = (monitor.alertContacts as string[] | null) ?? [];

  if (!isUp) {
    const newFailures = monitor.consecutiveFailures + 1;
    const shouldAlert = newFailures >= monitor.failThreshold && monitor.consecutiveFailures < monitor.failThreshold;

    await db
      .update(endpointMonitors)
      .set({
        lastCheckedAt: now,
        lastStatus: 'down',
        ...(responseTimeMs > 0 && { lastResponseMs: responseTimeMs }),
        consecutiveFailures: newFailures,
        ...(shouldAlert && !monitor.currentIncidentStart && { currentIncidentStart: now }),
      })
      .where(eq(endpointMonitors.id, monitorId));

    if (shouldAlert) {
      const errorDetail = error ?? `HTTP ${statusCode ?? 'timeout'}`;
      await sendAlert(
        alertContacts,
        `🔴 ${monitor.name} is DOWN`,
        `Your endpoint ${monitor.url} is DOWN.\n\nError: ${errorDetail}\nTime: ${now.toISOString()}`,
        endpointDownEmail({
          monitorName: monitor.name,
          monitorUrl: `${process.env['APP_URL'] ?? 'https://app.channelops.io'}/endpoint-monitors`,
          statusCode: statusCode ?? null,
          errorMessage: error ?? null,
          checkedAt: now.toISOString(),
        }),
      );
    }
  } else {
    const recovered = !wasUp && monitor.consecutiveFailures > 0;

    await db
      .update(endpointMonitors)
      .set({
        lastCheckedAt: now,
        lastStatus: 'up',
        lastResponseMs: responseTimeMs,
        consecutiveFailures: 0,
        ...(recovered && { currentIncidentStart: null }),
      })
      .where(eq(endpointMonitors.id, monitorId));

    if (recovered && monitor.alertOnRecovery) {
      await sendAlert(
        alertContacts,
        `✅ ${monitor.name} recovered`,
        `Your endpoint ${monitor.url} is back UP.\nResponse time: ${responseTimeMs}ms\nTime: ${now.toISOString()}`,
        endpointRecoveredEmail({
          monitorName: monitor.name,
          monitorUrl: `${process.env['APP_URL'] ?? 'https://app.channelops.io'}/endpoint-monitors`,
          responseMs: responseTimeMs,
          recoveredAt: now.toISOString(),
        }),
      );
    }
  }

  // Evaluate routing rules after each check
  await evaluateMonitorRules(db, {
    monitorId,
    orgId: monitor.orgId,
    isUp,
    statusCode,
    responseTimeMs,
    error,
    consecutiveFailures: monitor.consecutiveFailures + (isUp ? 0 : 1),
    bodySnippet: responseBody.slice(0, 2000),
  }).catch(err => console.error('[endpoint-monitor] rule evaluation failed:', err));
}
