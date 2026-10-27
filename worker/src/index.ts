import { Worker } from 'bullmq';
import { announcementQueue, reminderQueue, retryQueue, discordPollQueue, endpointMonitorQueue } from './queues/index.js';
import { processAnnouncement } from './processors/announcement.js';
import { processReminder } from './processors/reminder.js';
import { pollDiscordChannels } from './processors/discord-monitor.js';
import { processEndpointMonitorCheck } from './processors/endpoint-monitor.js';
import type { DispatchJob } from './processors/types.js';
import type { ReminderJob } from './processors/reminder.js';

const connection = { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' };

const announcementWorker = new Worker<DispatchJob>(
  announcementQueue.name,
  async job => {
    console.log(`[announcements] ${job.id} env=${job.data.env}`);
    await processAnnouncement(job.data);
  },
  {
    connection,
    concurrency: 5,
  }
);

const reminderWorker = new Worker<ReminderJob>(
  reminderQueue.name,
  async job => {
    console.log(`[reminders] ${job.id} reminderId=${job.data.reminderId}`);
    await processReminder(job.data);
  },
  { connection, concurrency: 3 }
);

const retryWorker = new Worker(
  retryQueue.name,
  async job => {
    console.log(`[retry] ${job.id}`);
    // TODO: implement retry processor
  },
  { connection }
);

const discordPollWorker = new Worker(
  discordPollQueue.name,
  async () => {
    await pollDiscordChannels();
  },
  { connection, concurrency: 1 }
);

const endpointMonitorWorker = new Worker<{ monitorId: string }>(
  endpointMonitorQueue.name,
  async job => {
    console.log(`[endpoint-monitor] checking ${job.data.monitorId}`);
    await processEndpointMonitorCheck(job.data);
  },
  { connection, concurrency: 10 }
);

endpointMonitorWorker.on('failed', (job, err) => {
  console.error(`[endpoint-monitor] failed ${job?.id}:`, err.message);
});

// Schedule a repeatable Discord poll every 30 seconds
discordPollQueue.add(
  'poll',
  {},
  { repeat: { every: 30_000 }, jobId: 'discord-poll-repeatable' }
).catch(err => console.error('[discord-poll] failed to schedule repeatable job:', err));

announcementWorker.on('completed', job => {
  console.log(`[announcements] completed ${job.id}`);
});

announcementWorker.on('failed', (job, err) => {
  console.error(`[announcements] failed ${job?.id}:`, err.message);
});

reminderWorker.on('completed', job => {
  console.log(`[reminders] completed ${job.id}`);
});

reminderWorker.on('failed', (job, err) => {
  console.error(`[reminders] failed ${job?.id}:`, err.message);
});

function gracefulShutdown(signal: string) {
  console.log(`${signal} — shutting down workers...`);
  Promise.all([
    announcementWorker.close(),
    reminderWorker.close(),
    retryWorker.close(),
    discordPollWorker.close(),
    endpointMonitorWorker.close(),
  ])
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

process.on('SIGTERM', () => { gracefulShutdown('SIGTERM'); });
process.on('SIGINT',  () => { gracefulShutdown('SIGINT'); });

console.log('worker started — queues: announcements, reminders, retry, discord-poll, endpoint-monitor');
