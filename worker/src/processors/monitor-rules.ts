/**
 * Monitor rule evaluator (§11.9).
 * Called after each endpoint check — evaluates routing rules and fires destinations.
 */

import { eq, and, lt } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import {
  endpointMonitorRules,
  endpointMonitorRuleConditions,
  endpointMonitorRuleDestinations,
  endpointMonitorRulePartnerCooldowns,
  partners,
} from '../db/index.js';
import { webAppUrl } from '../lib/web-app-url.js';

type CheckResult = {
  monitorId: string;
  orgId: string;
  isUp: boolean;
  statusCode: number | null;
  responseTimeMs: number | null;
  error: string | null;
  consecutiveFailures: number;
  bodySnippet?: string;
};

function evaluateCondition(cond: { field: string; operator: string; value: string }, result: CheckResult): boolean {
  let actual: string | number | null = null;
  switch (cond.field) {
    case 'status_code':
      actual = result.statusCode;
      break;
    case 'response_time_ms':
      actual = result.responseTimeMs;
      break;
    case 'consecutive_failures':
      actual = result.consecutiveFailures;
      break;
    case 'body_contains':
      actual = result.bodySnippet ?? '';
      break;
  }
  if (actual === null) return false;

  const numActual = Number(actual);
  const numValue = Number(cond.value);

  switch (cond.operator) {
    case 'eq':
      return actual.toString() === cond.value;
    case 'neq':
      return actual.toString() !== cond.value;
    case 'gt':
      return !isNaN(numActual) && numActual > numValue;
    case 'lt':
      return !isNaN(numActual) && numActual < numValue;
    case 'contains':
      return typeof actual === 'string' && actual.includes(cond.value);
    case 'not_contains':
      return typeof actual === 'string' && !actual.includes(cond.value);
    default:
      return false;
  }
}

export async function evaluateMonitorRules(db: Db, result: CheckResult): Promise<void> {
  const rules = await db.query.endpointMonitorRules.findMany({
    where: and(eq(endpointMonitorRules.monitorId, result.monitorId), eq(endpointMonitorRules.enabled, true)),
    with: { conditions: true, destinations: true },
    orderBy: (r, { asc }) => [asc(r.createdAt)],
  });

  const now = new Date();

  for (const rule of rules) {
    // Check global cooldown
    if (rule.lastFiredAt) {
      const cooldownMs = rule.cooldownMinutes * 60_000;
      if (now.getTime() - rule.lastFiredAt.getTime() < cooldownMs) continue;
    }

    // All conditions must pass
    const allPass = rule.conditions.every((cond) => evaluateCondition(cond, result));
    if (!allPass) continue;

    // Fire each destination
    for (const dest of rule.destinations) {
      await fireDestination(db, rule.id, dest, result, now).catch((err) => {
        console.error(`[monitor-rules] destination ${dest.type} failed for rule ${rule.id}:`, err);
      });
    }

    // Update lastFiredAt
    await db.update(endpointMonitorRules).set({ lastFiredAt: now }).where(eq(endpointMonitorRules.id, rule.id));

    if (rule.stopOnMatch) break;
  }
}

async function fireDestination(
  db: Db,
  ruleId: string,
  dest: { type: string; config: unknown },
  result: CheckResult,
  now: Date,
): Promise<void> {
  const cfg = dest.config as Record<string, string>;
  const resendKey = process.env['RESEND_API_KEY'];

  if (dest.type === 'email' && resendKey && cfg['to']) {
    const monitorUrl = cfg['monitorUrl'] ?? result.monitorId;
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
        to: cfg['to'],
        subject: cfg['subject'] ?? `Monitor alert — rule fired`,
        html: `<p>Monitor rule fired. Status: ${result.isUp ? 'up' : 'DOWN'}, code: ${result.statusCode ?? '—'}, ${result.responseTimeMs ?? '—'}ms. Monitor: ${monitorUrl}</p>${result.error ? `<p>Error: ${result.error}</p>` : ''}`,
      }),
    });
    return;
  }

  if (dest.type === 'create_ticket' && cfg['provider'] === 'linear') {
    const linearKey = process.env['LINEAR_API_KEY'];
    if (!linearKey || !cfg['projectId']) return;
    const title = cfg['title'] ?? `Monitor alert: ${result.monitorId}`;
    const description =
      cfg['description'] ??
      `Status: ${result.isUp ? 'up' : 'DOWN'}, HTTP ${result.statusCode ?? '—'}, ${result.responseTimeMs ?? '—'}ms.${result.error ? ' Error: ' + result.error : ''}`;
    await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { Authorization: linearKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation { issueCreate(input: { title: "${title.replace(/"/g, '\\"')}", description: "${description.replace(/"/g, '\\"')}", teamId: "${cfg['projectId']}" }) { issue { id } } }`,
      }),
    });
    return;
  }

  if (dest.type === 'announce_partner' && cfg['partnerId']) {
    // Check per-partner cooldown
    const cooldown = await db.query.endpointMonitorRulePartnerCooldowns.findFirst({
      where: and(
        eq(endpointMonitorRulePartnerCooldowns.ruleId, ruleId),
        eq(endpointMonitorRulePartnerCooldowns.partnerId, cfg['partnerId']),
      ),
    });
    if (cooldown) {
      // Reuse parent rule cooldown minutes
      const rule = await db.query.endpointMonitorRules.findFirst({
        where: eq(endpointMonitorRules.id, ruleId),
        columns: { cooldownMinutes: true },
      });
      if (rule && now.getTime() - cooldown.lastFiredAt.getTime() < rule.cooldownMinutes * 60_000) {
        return; // still in cooldown for this partner
      }
    }

    const appUrl = webAppUrl();
    const template =
      cfg['template'] ??
      `⚠️ Service alert. ${result.isUp ? 'Service has recovered.' : 'We are investigating an issue.'} Status: HTTP ${result.statusCode ?? '—'}. Details: ${appUrl}`;

    // In a real fan-out: look up partner's preferred channel and send via the dispatcher.
    // Logging the intent here — full dispatch requires the partner's connected channel.
    console.log(
      `[monitor-rules] announce_partner rule ${ruleId}: would send to partner ${cfg['partnerId']}: "${template}"`,
    );

    // Upsert cooldown record
    await db
      .insert(endpointMonitorRulePartnerCooldowns)
      .values({ ruleId, partnerId: cfg['partnerId'], lastFiredAt: now })
      .onConflictDoUpdate({
        target: [endpointMonitorRulePartnerCooldowns.ruleId, endpointMonitorRulePartnerCooldowns.partnerId],
        set: { lastFiredAt: now },
      });
  }
}
