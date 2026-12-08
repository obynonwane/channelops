/**
 * BullMQ queue handles used by the API to enqueue jobs.
 * The worker (apps/worker) processes these same queues.
 * Both connect to the same Redis instance.
 */

import { Queue } from 'bullmq';

const connection = { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' };

export const announcementQueue = new Queue('announcements', { connection });

export const reminderQueue = new Queue('reminders', { connection });

// Correction dispatch — enqueued by POST /announcements/:id/correct
export const correctionQueue = new Queue('correction', { connection });

// Per-channel send jobs — enqueued by the retry endpoint and the worker
export const channelDispatchQueue = new Queue('channel-dispatch', { connection });

// Channel health checks — the worker's `channel-health` queue; Slack events ask for a check at once.
export const channelHealthQueue = new Queue('channel-health', { connection });

// Deployment smoke test: a no-side-effect ping the worker answers (see routes/smoke.ts).
export const smokeQueue = new Queue('smoke-ping', { connection });
