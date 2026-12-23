/**
 * Dispatcher — enqueues announcement jobs in BullMQ.
 * The worker does the actual sending; this service is purely for enqueueing.
 */

import { announcementQueue } from '../queues.js';

export type DispatchJob = {
  announcementId: string;
  env: 'live' | 'test';
};

// BullMQ rejects ':' in a custom job id.
function scheduledJobId(announcementId: string, sendAt: Date): string {
  return `send-live-${announcementId}-${sendAt.getTime()}`;
}

/** Removes the queued send of a scheduled announcement. A job that is already gone is not an error. */
export async function removeScheduledJob(announcementId: string, sendAt: Date | null): Promise<void> {
  if (!sendAt) return;
  const job = await announcementQueue.getJob(scheduledJobId(announcementId, sendAt));
  if (!job) return;
  try {
    await job.remove();
  } catch {
    // Already picked up by the worker, which skips a cancelled or draft message.
  }
}

export async function dispatchAnnouncement(
  announcementId: string,
  env: 'live' | 'test' = 'live',
  delay?: number, // milliseconds from now
  sendAt?: Date,
): Promise<string> {
  const job = await announcementQueue.add(
    `send:${env}:${announcementId}`,
    { announcementId, env } satisfies DispatchJob,
    {
      ...(delay !== undefined && { delay }),
      ...(env === 'live' && sendAt && { jobId: scheduledJobId(announcementId, sendAt) }),
      priority: env === 'test' ? 1 : 10, // test sends are high priority
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    },
  );
  return job.id ?? announcementId;
}
