/**
 * Dispatcher — enqueues announcement jobs in BullMQ.
 * The worker does the actual sending; this service is purely for enqueueing.
 */

import { announcementQueue } from '../queues.js';

export type DispatchJob = {
  announcementId: string;
  env: 'live' | 'test';
};

export async function dispatchAnnouncement(
  announcementId: string,
  env: 'live' | 'test' = 'live',
  delay?: number, // milliseconds from now
): Promise<string> {
  const job = await announcementQueue.add(
    `send:${env}:${announcementId}`,
    { announcementId, env } satisfies DispatchJob,
    {
      ...(delay !== undefined && { delay }),
      priority: env === 'test' ? 1 : 10, // test sends are high priority
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    },
  );
  return job.id ?? announcementId;
}
