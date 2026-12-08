/**
 * Delivery retry processor — exponential backoff re-dispatch for failed channel sends.
 *
 * PRD §10.6 retry schedule:
 *   Attempt 1 — immediate (initial dispatch)
 *   Attempt 2 — 2 min
 *   Attempt 3 — 10 min
 *   Attempt 4 — 1 hr
 *   Attempt 5 — 6 hr
 *   → permanently_failed after attempt 5
 *
 * Non-retryable errors (401/403/404) are marked permanently_failed immediately.
 * Circuit breaker: after 3 permanently_failed sends to the same channel in 24h,
 * sets channelHealth.circuit_open = true and notifies org admins.
 */

import { eq, and, gte, count } from 'drizzle-orm';
import { createDb, deliveryLog, channelHealth, channels, getSystemSetting } from '../db/index.js';
import { processChannelDispatch, type ChannelDispatchJob } from './channel-dispatch.js';
import { retryQueue } from '../queues/index.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { isDeadChannel } from '../lib/send-errors.js';
import { webAppUrl } from '../lib/web-app-url.js';

export type RetryJob = ChannelDispatchJob & { attemptNumber: number };

// Delays between retries (for attempts 2–5). Index 0 = delay before attempt 2, etc.
const DELAYS_MS = [2 * 60_000, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000];
const MAX_ATTEMPTS = 5;

async function getRetryConfig(): Promise<{
  maxAttempts: number;
  circuitBreakerFailures: number;
  circuitBreakerWindowHours: number;
}> {
  const [maxStr, failStr, windowStr] = await Promise.all([
    getSystemSetting('max_announcement_attempts'),
    getSystemSetting('circuit_breaker_failure_threshold'),
    getSystemSetting('circuit_breaker_window_hours'),
  ]);
  return {
    maxAttempts: parseInt(maxStr, 10) || MAX_ATTEMPTS,
    circuitBreakerFailures: parseInt(failStr, 10) || 3,
    circuitBreakerWindowHours: parseInt(windowStr, 10) || 24,
  };
}

// HTTP status codes that indicate retrying is pointless — mark permanently_failed immediately
const NON_RETRYABLE_STATUS = [401, 403, 404];

/** The plain reason for a channel that is gone, so the stored error carries no class name. */
const errorText = (err: unknown) => (isDeadChannel(err) ? err.message : String(err));

export function isNonRetryable(err: unknown): boolean {
  if (isDeadChannel(err)) return true;
  if (!(err instanceof Error)) return false;
  const msg = err.message;
  return NON_RETRYABLE_STATUS.some((code) => msg.includes(String(code)));
}

async function checkAndTripCircuitBreaker(
  db: ReturnType<typeof createDb>,
  channelId: string,
  orgId: string,
  reason: string,
): Promise<void> {
  const { circuitBreakerFailures, circuitBreakerWindowHours } = await getRetryConfig();
  const since = new Date(Date.now() - circuitBreakerWindowHours * 60 * 60 * 1000);

  // Count permanently_failed deliveries to this channel in the configured window
  const [result] = await db
    .select({ cnt: count() })
    .from(deliveryLog)
    .where(
      and(
        eq(deliveryLog.channelId, channelId),
        eq(deliveryLog.status, 'permanently_failed'),
        gte(deliveryLog.sentAt!, since),
      ),
    );

  const failCount = Number(result?.cnt ?? 0);

  if (failCount >= circuitBreakerFailures) {
    // Trip the circuit breaker
    await db
      .insert(channelHealth)
      .values({
        channelId,
        status: 'disconnected',
        circuitOpen: true,
        circuitOpenAt: new Date(),
        circuitOpenReason: reason,
        failureCount24h: failCount,
        lastCheckedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: channelHealth.channelId,
        set: {
          circuitOpen: true,
          circuitOpenAt: new Date(),
          circuitOpenReason: reason,
          failureCount24h: failCount,
          lastCheckedAt: new Date(),
        },
      });

    const channel = await db.query.channels.findFirst({
      where: eq(channels.id, channelId),
      columns: { name: true, platform: true, orgId: true },
    });

    const appUrl = webAppUrl();
    const platformLabel = channel?.platform
      ? channel.platform.charAt(0).toUpperCase() + channel.platform.slice(1).replace('_', ' ')
      : 'channel';

    await notifyOrgAdmins(
      orgId,
      `⚠ Channel paused after repeated failures — ${channel?.name ?? channelId}`,
      `Your ${platformLabel} channel "${channel?.name ?? channelId}" has failed 3 or more times in the last 24 hours.\n\nNew sends to this channel are paused until you reconnect or manually reset it.\n\nReason: ${reason}\n\nCheck and reset: ${appUrl}/channels`,
    ).catch(() => {});

    console.warn(`[retry] circuit breaker tripped for channel=${channelId} after ${failCount} failures in 24h`);
  }
}

export async function processRetry(data: RetryJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { announcementId, channelId, env, attemptNumber } = data;
  const { maxAttempts } = await getRetryConfig();

  // Check circuit breaker before attempting
  const health = await db.query.channelHealth.findFirst({
    where: eq(channelHealth.channelId, channelId),
    columns: { circuitOpen: true },
  });
  if (health?.circuitOpen) {
    await db
      .update(deliveryLog)
      .set({ status: 'skipped', error: 'Channel circuit breaker open — paused until operator resets' })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
    console.warn(`[retry] skipping ann=${announcementId} ch=${channelId} — circuit open`);
    return;
  }

  try {
    await processChannelDispatch({ announcementId, channelId, env });

    await db
      .update(deliveryLog)
      .set({ attemptCount: attemptNumber })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
  } catch (err) {
    const errStr = errorText(err);

    // Non-retryable: mark permanently_failed immediately regardless of attempt count
    if (isNonRetryable(err)) {
      await db
        .update(deliveryLog)
        .set({ status: 'permanently_failed', error: errStr, attemptCount: attemptNumber })
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
      console.error(
        `[retry] non-retryable error — permanently_failed ann=${announcementId} ch=${channelId}: ${errStr}`,
      );

      // Get orgId for circuit breaker check
      const logRow = await db.query.deliveryLog.findFirst({
        where: and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)),
      });
      if (logRow) {
        const ch = await db.query.channels.findFirst({ where: eq(channels.id, channelId), columns: { orgId: true } });
        if (ch) await checkAndTripCircuitBreaker(db, channelId, ch.orgId, errStr);
      }
      return;
    }

    const nextAttempt = attemptNumber + 1;

    if (nextAttempt > maxAttempts) {
      await db
        .update(deliveryLog)
        .set({ status: 'permanently_failed', error: errStr, attemptCount: attemptNumber })
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
      console.error(`[retry] permanently_failed ann=${announcementId} ch=${channelId} after ${attemptNumber} attempts`);

      // Check circuit breaker
      const ch = await db.query.channels.findFirst({ where: eq(channels.id, channelId), columns: { orgId: true } });
      if (ch) await checkAndTripCircuitBreaker(db, channelId, ch.orgId, errStr);
      return;
    }

    const delay = DELAYS_MS[attemptNumber - 1] ?? DELAYS_MS[DELAYS_MS.length - 1]!;
    await retryQueue.add('retry', { announcementId, channelId, env, attemptNumber: nextAttempt }, { delay });
    console.warn(
      `[retry] attempt ${attemptNumber} failed — re-queued in ${delay / 60_000}min (next attempt ${nextAttempt})`,
    );
    throw err;
  }
}
