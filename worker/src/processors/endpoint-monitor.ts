import { eq, and, lte, gte, desc } from 'drizzle-orm';
import {
  createDb,
  endpointMonitors,
  endpointMonitorResults,
  endpointMonitorMaintenanceWindows,
} from '../db/index.js';

export interface EndpointMonitorJob {
  monitorId: string;
}

async function sendAlert(
  contacts: string[],
  subject: string,
  text: string
): Promise<void> {
  const apiKey = process.env['RESEND_API_KEY'];
  const from = process.env['EMAIL_FROM'] ?? 'alerts@channelops.io';
  if (!apiKey || contacts.length === 0) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: contacts, subject, text }),
    });
  } catch {
    // Non-fatal — alert delivery failure should not fail the monitor check
  }
}

export async function processEndpointMonitorCheck(data: EndpointMonitorJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { monitorId } = data;

  const monitor = await db.query.endpointMonitors.findFirst({
    where: eq(endpointMonitors.id, monitorId),
  });
  if (!monitor || monitor.paused) return;

  // Check for active maintenance window
  const now = new Date();
  const activeWindow = await db.query.endpointMonitorMaintenanceWindows.findFirst({
    where: and(
      eq(endpointMonitorMaintenanceWindows.monitorId, monitorId),
      lte(endpointMonitorMaintenanceWindows.startsAt, now),
      gte(endpointMonitorMaintenanceWindows.endsAt, now)
    ),
  });

  if (activeWindow) {
    await db.insert(endpointMonitorResults).values({
      monitorId,
      isUp: true,
      resultType: 'maintenance',
    });
    return;
  }

  // Perform the HTTP check
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), monitor.timeoutMs);
  const start = Date.now();

  let statusCode: number | null = null;
  let isUp = false;
  let error: string | null = null;
  let responseTimeMs = 0;

  try {
    const reqHeaders = (monitor.headers as Record<string, string> | null) ?? {};
    const res = await fetch(monitor.url, {
      method: monitor.method,
      headers: reqHeaders,
      ...(monitor.body && monitor.method === 'POST' && { body: monitor.body }),
      signal: controller.signal,
    });
    responseTimeMs = Date.now() - start;
    statusCode = res.status;
    isUp = res.status === monitor.expectedStatus;
  } catch (err) {
    responseTimeMs = Date.now() - start;
    error = err instanceof Error ? err.message : String(err);
    isUp = false;
  } finally {
    clearTimeout(timer);
  }

  // Record result
  await db.insert(endpointMonitorResults).values({
    monitorId,
    ...(statusCode !== null && { statusCode }),
    responseTimeMs,
    isUp,
    ...(error && { error }),
    resultType: 'check',
  });

  // Get the previous result to detect state changes
  const prevResult = await db.query.endpointMonitorResults.findFirst({
    where: and(
      eq(endpointMonitorResults.monitorId, monitorId),
      eq(endpointMonitorResults.resultType, 'check')
    ),
    orderBy: [desc(endpointMonitorResults.checkedAt)],
    offset: 1, // skip the one we just inserted
  });

  const wasUp = prevResult?.isUp ?? true; // assume up if no history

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
        `Your endpoint ${monitor.url} is DOWN.\n\nError: ${errorDetail}\nTime: ${now.toISOString()}\n\nMonitored by ChannelOps.`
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
      const downtimeMs = monitor.currentIncidentStart
        ? now.getTime() - monitor.currentIncidentStart.getTime()
        : null;
      const downtimeStr = downtimeMs
        ? `Downtime: ${Math.round(downtimeMs / 1000)}s`
        : '';
      await sendAlert(
        alertContacts,
        `✅ ${monitor.name} recovered`,
        `Your endpoint ${monitor.url} is back UP.\nResponse time: ${responseTimeMs}ms\n${downtimeStr}\nTime: ${now.toISOString()}\n\nMonitored by ChannelOps.`
      );
    }
  }
}
