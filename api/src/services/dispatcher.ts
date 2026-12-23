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

/** Removes the queued send of a scheduled announcement, including one queued before jobs had an id. Best effort: the worker skips a message that is no longer scheduled. */
export async function removeScheduledJob(announcementId: string, sendAt: Date | null): Promise<void> {
  try {
    const job = sendAt ? await announcementQueue.getJob(scheduledJobId(announcementId, sendAt)) : null;
    if (job) {
      await job.remove();
      return;
    }
    for (const delayed of await announcementQueue.getDelayed(0, 999)) {
      if (delayed.data.announcementId === announcementId && delayed.data.env === 'live') await delayed.remove();
    }
  } catch (err) {
    console.error('Could not remove the queued send', announcementId, err);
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
