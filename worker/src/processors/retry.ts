/**
 * Delivery retry processor — exponential backoff re-dispatch for failed channel sends.
 *
 * Attempts: 1 → 5 min delay, 2 → 30 min delay, 3 → permanently_failed.
 * Enqueued by the channelDispatchWorker on failure (index.ts).
 */

import { eq, and } from 'drizzle-orm';
import { createDb, deliveryLog } from '../db/index.js';
import { processChannelDispatch, type ChannelDispatchJob } from './channel-dispatch.js';
import { retryQueue } from '../queues/index.js';

export type RetryJob = ChannelDispatchJob & { attemptNumber: number };

const DELAYS_MS = [
  5 * 60_000,  // attempt 1: 5 minutes
  30 * 60_000, // attempt 2: 30 minutes
];
const MAX_ATTEMPTS = 3;

export async function processRetry(data: RetryJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { announcementId, channelId, env, attemptNumber } = data;

  try {
    await processChannelDispatch({ announcementId, channelId, env });

    await db.update(deliveryLog)
      .set({ attemptCount: attemptNumber })
      .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
  } catch (err) {
    const nextAttempt = attemptNumber + 1;

    if (nextAttempt > MAX_ATTEMPTS) {
      await db.update(deliveryLog)
        .set({ status: 'permanently_failed', error: String(err), attemptCount: attemptNumber })
        .where(and(eq(deliveryLog.announcementId, announcementId), eq(deliveryLog.channelId, channelId)));
      console.error(`[retry] permanently_failed ann=${announcementId} ch=${channelId} after ${attemptNumber} attempts`);
      return;
    }

    const delay = DELAYS_MS[attemptNumber - 1] ?? 30 * 60_000;
    await retryQueue.add('retry', { announcementId, channelId, env, attemptNumber: nextAttempt }, { delay });
    console.warn(`[retry] attempt ${attemptNumber} failed — re-queued in ${delay / 60_000}min`);
    throw err;
  }
}
