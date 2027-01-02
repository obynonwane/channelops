import { isDeadChannel } from './lib/send-errors.js';
import { Worker, Queue as BullQueue } from 'bullmq';
import {
  announcementQueue,
  reminderQueue,
  retryQueue,
  discordPollQueue,
  endpointMonitorQueue,
  channelHealthQueue,
  sandboxSetupQueue,
  approvalEscalationQueue,
  channelDispatchQueue,
  ackPollQueue,
  heldSendsQueue,
  emailDeliverabilityQueue,
  allowanceResetQueue,
  billingRunQueue,
} from './queues/index.js';
import { processAnnouncement } from './processors/announcement.js';
import { processReminder } from './processors/reminder.js';
import { pollDiscordChannels } from './processors/discord-monitor.js';
import { processEndpointMonitorCheck } from './processors/endpoint-monitor.js';
import {
  processChannelHealth,
  scheduleChannelHealthChecks,
  type ChannelHealthJob,
} from './processors/channel-health.js';
import { processSandboxSetup, type SandboxSetupJob } from './processors/sandbox-setup.js';
import { processApprovalEscalations } from './processors/approval-escalation.js';
import { processChannelDispatch, type ChannelDispatchJob } from './processors/channel-dispatch.js';
import { expireWaitingWhatsApp } from './processors/whatsapp-waiting-sweep.js';
import { processAckPoll } from './processors/ack-poll.js';
import { processHeldSends } from './processors/held-sends.js';
import { processEmailDeliverability } from './processors/email-deliverability.js';
import { processAllowanceReset } from './processors/allowance-reset.js';
import { processBillingRun } from './processors/billing-run.js';
import { processRetry, type RetryJob } from './processors/retry.js';
import { processCrmSync, type CrmSyncJob } from './processors/crm-sync.js';
import { processCrmSyncSweep } from './processors/crm-sync-sweep.js';
import { processOwnerSuccession } from './processors/owner-succession.js';
import { validateAiConfig } from './lib/ai-models.js';
import { processAutopilotDraft, type AutopilotDraftJob } from './processors/autopilot-draft.js';
import { processTrialNotifications } from './processors/trial-notifications.js';
import { processSmsNumberExpiry } from './processors/sms-number-expiry.js';
import {
  crmSyncQueue,
  crmSyncSweepQueue,
  ownerSuccessionQueue,
  autopilotDraftQueue,
  trialNotificationsQueue,
  correctionQueue,
} from './queues/index.js';
import { processCorrection, type CorrectionJob } from './processors/correction.js';
import { processScheduledReports } from './processors/scheduled-reports.js';
import { processFirstMonthDigest } from './processors/first-month-digest.js';
import { processPartnerEngagement } from './processors/partner-engagement.js';
import { processSegmentAlerts } from './processors/segment-alert.js';
import { processAckEscalation } from './processors/ack-escalation.js';
import { processWebhookDelivery, type WebhookDeliveryJob } from './processors/webhook-delivery.js';
import {
  scheduledReportsQueue,
  firstMonthDigestQueue,
  partnerEngagementQueue,
  segmentAlertQueue,
  webhookDeliveryQueue,
  smsNumberExpiryQueue,
} from './queues/index.js';
import type { DispatchJob } from './processors/types.js';
import type { ReminderJob } from './processors/reminder.js';
import { processSmokePing, type SmokePingJob } from './processors/smoke.js';
import { smokeQueue } from './queues/index.js';

// ── Startup env check ────────────────────────────────────────────────────────
const REQUIRED_ENV = ['DATABASE_URL', 'BETTER_AUTH_SECRET'] as const;
const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missing.length > 0) {
  console.error(`[worker] Missing required environment variables: ${missing.join(', ')}`);
  console.error('[worker] Set them in worker/.env and restart.');
  process.exit(1);
}
// ─────────────────────────────────────────────────────────────────────────────

validateAiConfig();

const connection = { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' };

const announcementWorker = new Worker<DispatchJob>(
  announcementQueue.name,
  async (job) => {
    console.log(`[announcements] ${job.id} env=${job.data.env}`);
    await processAnnouncement(job.data);
  },
  {
    connection,
    concurrency: 5,
  },
);

const reminderWorker = new Worker<ReminderJob>(
  reminderQueue.name,
  async (job) => {
    console.log(`[reminders] ${job.id} reminderId=${job.data.reminderId}`);
    await processReminder(job.data);
  },
  { connection, concurrency: 3 },
);

const retryWorker = new Worker<RetryJob>(
  retryQueue.name,
  async (job) => {
    console.log(`[retry] ${job.id} ann=${job.data.announcementId} attempt=${job.data.attemptNumber}`);
    await processRetry(job.data);
  },
  { connection },
);

const crmSyncWorker = new Worker<CrmSyncJob>(
  crmSyncQueue.name,
  async (job) => {
    console.log(`[crm-sync] org=${job.data.orgId} provider=${job.data.provider}`);
    await processCrmSync(job.data);
  },
  { connection, concurrency: 3 },
);

const crmSyncSweepWorker = new Worker(
  crmSyncSweepQueue.name,
  async () => {
    console.log('[crm-sync-sweep] sweeping active CRM connections');
    await processCrmSyncSweep();
  },
  { connection, concurrency: 1 },
);

crmSyncSweepWorker.on('failed', (job, err) => {
  console.error(`[crm-sync-sweep] failed ${job?.id}:`, err.message);
});

const discordPollWorker = new Worker(
  discordPollQueue.name,
  async () => {
    await pollDiscordChannels();
  },
  { connection, concurrency: 1 },
);

const endpointMonitorWorker = new Worker<{ monitorId: string }>(
  endpointMonitorQueue.name,
  async (job) => {
    console.log(`[endpoint-monitor] checking ${job.data.monitorId}`);
    await processEndpointMonitorCheck(job.data);
  },
  { connection, concurrency: 10 },
);

endpointMonitorWorker.on('failed', (job, err) => {
  console.error(`[endpoint-monitor] failed ${job?.id}:`, err.message);
});

const channelHealthWorker = new Worker<ChannelHealthJob>(
  channelHealthQueue.name,
  async (job) => {
    if (job.data.channelId === '__fanout__') {
      console.log('[channel-health] fanout — enqueuing individual checks');
      await scheduleChannelHealthChecks(channelHealthQueue);
    } else {
      console.log(`[channel-health] checking ${job.data.channelId}`);
      await processChannelHealth(job.data);
    }
  },
  { connection, concurrency: 20 },
);

channelHealthWorker.on('failed', (job, err) => {
  console.error(`[channel-health] failed ${job?.id}:`, err.message);
});

const sandboxSetupWorker = new Worker<SandboxSetupJob>(
  sandboxSetupQueue.name,
  async (job) => {
    console.log(`[sandbox-setup] conn=${job.data.platformConnectionId}`);
    await processSandboxSetup(job.data);
  },
  { connection, concurrency: 5 },
);

const approvalEscalationWorker = new Worker(
  approvalEscalationQueue.name,
  async () => {
    await processApprovalEscalations();
  },
  { connection },
);

const channelDispatchWorker = new Worker<ChannelDispatchJob>(
  channelDispatchQueue.name,
  async (job) => {
    console.log(`[channel-dispatch] ann=${job.data.announcementId} ch=${job.data.channelId}`);
    await processChannelDispatch(job.data);
  },
  { connection, concurrency: 10 },
);

channelDispatchWorker.on('failed', (job, err) => {
  console.error(`[channel-dispatch] failed ${job?.id}:`, err.message);
  if (job?.data && !isDeadChannel(err)) {
    const { announcementId, channelId, env } = job.data;
    // PRD §10.6: attempt 2 fires after 2 minutes
    retryQueue
      .add('retry', { announcementId, channelId, env, attemptNumber: 1 }, { delay: 2 * 60_000 })
      .catch((e) => console.error('[channel-dispatch] failed to enqueue retry:', e));
  }
});

const ackPollWorker = new Worker(
  ackPollQueue.name,
  async () => {
    await processAckPoll();
  },
  { connection, concurrency: 1 },
);

ackPollWorker.on('failed', (job, err) => {
  console.error(`[ack-poll] failed ${job?.id}:`, err.message);
});

const heldSendsWorker = new Worker(
  heldSendsQueue.name,
  async () => {
    try {
      await processHeldSends();
    } finally {
      await expireWaitingWhatsApp().catch((err) => console.error('[whatsapp-waiting] expiry failed:', err));
    }
  },
  { connection, concurrency: 1 },
);

heldSendsWorker.on('failed', (job, err) => {
  console.error(`[held-sends] failed ${job?.id}:`, err.message);
});

const emailDeliverabilityWorker = new Worker(
  emailDeliverabilityQueue.name,
  async () => {
    await processEmailDeliverability();
  },
  { connection, concurrency: 1 },
);

emailDeliverabilityWorker.on('failed', (job, err) => {
  console.error(`[email-deliverability] failed ${job?.id}:`, err.message);
});

const billingRunWorker = new Worker(
  billingRunQueue.name,
  async () => {
    console.log('[billing-run]', await processBillingRun());
  },
  { connection, concurrency: 1 },
);

billingRunWorker.on('failed', (job, err) => {
  console.error(`[billing-run] failed ${job?.id}:`, err.message);
});

const allowanceResetWorker = new Worker(
  allowanceResetQueue.name,
  async () => {
    console.log('[allowance-reset]', await processAllowanceReset());
  },
  { connection, concurrency: 1 },
);

allowanceResetWorker.on('failed', (job, err) => {
  console.error(`[allowance-reset] failed ${job?.id}:`, err.message);
});

approvalEscalationWorker.on('failed', (job, err) => {
  console.error(`[approval-escalation] Job ${job?.id} failed:`, err);
});

sandboxSetupWorker.on('failed', (job, err) => {
  console.error(`[sandbox-setup] failed ${job?.id}:`, err.message);
});

// Schedule a repeatable Discord poll every 30 seconds. While the live Gateway is up for a connection the poll skips it
// except once every few minutes as a safety net (see lib/discord-gateway-live.ts).
discordPollQueue
  .add('poll', {}, { repeat: { every: 30_000 }, jobId: 'discord-poll-repeatable' })
  .catch((err) => console.error('[discord-poll] failed to schedule repeatable job:', err));

// Schedule channel health fanout every hour
channelHealthQueue
  .add('fanout', { channelId: '__fanout__' }, { repeat: { every: 3_600_000 }, jobId: 'channel-health-hourly' })
  .catch((err) => console.error('[channel-health] failed to schedule repeatable job:', err));

// The fanout job ID triggers scheduleChannelHealthChecks inside the worker
// by checking for the special '__fanout__' channelId

approvalEscalationQueue
  .add('sweep', {}, { repeat: { every: 15 * 60_000 }, jobId: 'approval-escalation-sweep' })
  .catch((err) => console.error('[approval-escalation] failed to schedule repeatable job:', err));

// Schedule ack poll every 30 min
ackPollQueue
  .add('poll', {}, { repeat: { every: 30 * 60_000 }, jobId: 'ack-poll-repeatable' })
  .catch((err) => console.error('[ack-poll] failed to schedule repeatable job:', err));

billingRunQueue
  .add('run', {}, { repeat: { every: 60 * 60_000 }, jobId: 'billing-run-repeatable' })
  .catch((err) => console.error('[billing-run] failed to schedule repeatable job:', err));

allowanceResetQueue
  .add('reset', {}, { repeat: { every: 60 * 60_000 }, jobId: 'allowance-reset-repeatable' })
  .catch((err) => console.error('[allowance-reset] failed to schedule repeatable job:', err));

emailDeliverabilityQueue
  .add('check', {}, { repeat: { every: 60 * 60_000 }, jobId: 'email-deliverability-repeatable' })
  .catch((err) => console.error('[email-deliverability] failed to schedule repeatable job:', err));

heldSendsQueue
  .add('sweep', {}, { repeat: { every: 15 * 60_000 }, jobId: 'held-sends-repeatable' })
  .catch((err) => console.error('[held-sends] failed to schedule repeatable job:', err));

// Schedule CRM sync sweep every 6 hours
crmSyncSweepQueue
  .add('sweep', {}, { repeat: { every: 6 * 60 * 60_000 }, jobId: 'crm-sync-sweep-repeatable' })
  .catch((err) => console.error('[crm-sync-sweep] failed to schedule repeatable job:', err));

// Owner succession: check daily for inactive owners
const ownerSuccessionWorker = new Worker(
  ownerSuccessionQueue.name,
  async () => {
    console.log('[owner-succession] checking inactive owners');
    await processOwnerSuccession();
  },
  { connection, concurrency: 1 },
);

ownerSuccessionWorker.on('failed', (job, err) => {
  console.error(`[owner-succession] failed ${job?.id}:`, err.message);
});

ownerSuccessionQueue
  .add('check', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'owner-succession-daily' })
  .catch((err) => console.error('[owner-succession] failed to schedule repeatable job:', err));

// Autopilot draft — Claude generates announcement draft from inbound trigger payload
const autopilotDraftWorker = new Worker<AutopilotDraftJob>(
  autopilotDraftQueue.name,
  async (job) => {
    console.log(`[autopilot-draft] trigger=${job.data.triggerId}`);
    await processAutopilotDraft(job.data);
  },
  { connection, concurrency: 3 },
);
autopilotDraftWorker.on('failed', (job, err) => {
  console.error(`[autopilot-draft] failed ${job?.id}:`, err.message);
});

// Trial notifications — daily sweep
const trialNotificationsWorker = new Worker(
  trialNotificationsQueue.name,
  async () => {
    console.log('[trial-notifications] sweeping');
    await processTrialNotifications();
  },
  { connection, concurrency: 1 },
);
trialNotificationsWorker.on('failed', (job, err) => {
  console.error(`[trial-notifications] failed ${job?.id}:`, err.message);
});
trialNotificationsQueue
  .add('sweep', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'trial-notifications-daily' })
  .catch((err) => console.error('[trial-notifications] failed to schedule repeatable job:', err));

// SMS number expiry — daily sweep, releases expired dedicated numbers via Twilio
const smsNumberExpiryWorker = new Worker(
  smsNumberExpiryQueue.name,
  async () => {
    console.log('[sms-number-expiry] sweeping expired numbers');
    await processSmsNumberExpiry();
  },
  { connection, concurrency: 1 },
);
smsNumberExpiryWorker.on('failed', (job, err) => {
  console.error(`[sms-number-expiry] failed ${job?.id}:`, err.message);
});
smsNumberExpiryQueue
  .add('sweep', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'sms-number-expiry-daily' })
  .catch((err) => console.error('[sms-number-expiry] failed to schedule repeatable job:', err));

announcementWorker.on('completed', (job) => {
  console.log(`[announcements] completed ${job.id}`);
});

announcementWorker.on('failed', (job, err) => {
  console.error(`[announcements] failed ${job?.id}:`, err.message);
});

reminderWorker.on('completed', (job) => {
  console.log(`[reminders] completed ${job.id}`);
});

reminderWorker.on('failed', (job, err) => {
  console.error(`[reminders] failed ${job?.id}:`, err.message);
});

// Graceful shutdown. Worker.close() stops taking new jobs and WAITS for jobs already running, so the
// container's stop window (compose `stop_grace_period`) must be longer than the slowest job. A job
// killed mid-run is not lost: BullMQ marks it stalled and another worker retries it, so processors
// should stay idempotent. SHUTDOWN_TIMEOUT_MS is the hard limit before we exit anyway.
let shuttingDown = false;
function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} — shutting down workers...`);
  const timeoutMs = Number(process.env['SHUTDOWN_TIMEOUT_MS'] ?? 110_000);
  const force = setTimeout(() => {
    console.error(`[worker] shutdown still waiting after ${timeoutMs}ms, exiting`);
    process.exit(1);
  }, timeoutMs);
  force.unref();
  Promise.all([
    smokeWorker?.close(),
    announcementWorker.close(),
    reminderWorker.close(),
    retryWorker.close(),
    crmSyncWorker.close(),
    crmSyncSweepWorker.close(),
    discordPollWorker.close(),
    endpointMonitorWorker.close(),
    channelHealthWorker.close(),
    sandboxSetupWorker.close(),
    approvalEscalationWorker.close(),
    channelDispatchWorker.close(),
    ackPollWorker.close(),
    ownerSuccessionWorker.close(),
    autopilotDraftWorker.close(),
    trialNotificationsWorker.close(),
    correctionWorker.close(),
    scheduledReportsWorker.close(),
    firstMonthDigestWorker.close(),
    partnerEngagementWorker.close(),
    segmentAlertWorker.close(),
    ackEscalationWorker.close(),
    webhookDeliveryWorker.close(),
    smsNumberExpiryWorker.close(),
  ])
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

process.on('SIGTERM', () => {
  gracefulShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  gracefulShutdown('SIGINT');
});

crmSyncWorker.on('failed', (job, err) => {
  console.error(`[crm-sync] failed ${job?.id}:`, err.message);
});

retryWorker.on('failed', (job, err) => {
  console.error(`[retry] failed ${job?.id}:`, err.message);
});

// ── Correction dispatch worker ────────────────────────────────────────────────
const correctionWorker = new Worker<CorrectionJob>(
  correctionQueue.name,
  async (job) => {
    console.log(`[correction] dispatching correctionId=${job.data.correctionId}`);
    await processCorrection(job.data);
  },
  { connection },
);
correctionWorker.on('failed', (job, err) => {
  console.error(`[correction] failed ${job?.id}:`, err.message);
});

// Scheduled reports — daily sweep
const scheduledReportsWorker = new Worker(
  scheduledReportsQueue.name,
  async () => {
    console.log('[scheduled-reports] sweeping due reports');
    await processScheduledReports();
  },
  { connection, concurrency: 1 },
);
scheduledReportsWorker.on('failed', (job, err) => {
  console.error(`[scheduled-reports] failed ${job?.id}:`, err.message);
});
scheduledReportsQueue
  .add('sweep', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'scheduled-reports-daily' })
  .catch((err) => console.error('[scheduled-reports] failed to schedule repeatable job:', err));

// First-month digest — daily sweep
const firstMonthDigestWorker = new Worker(
  firstMonthDigestQueue.name,
  async () => {
    console.log('[first-month-digest] sweeping new orgs');
    await processFirstMonthDigest();
  },
  { connection, concurrency: 1 },
);
firstMonthDigestWorker.on('failed', (job, err) => {
  console.error(`[first-month-digest] failed ${job?.id}:`, err.message);
});
firstMonthDigestQueue
  .add('sweep', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'first-month-digest-daily' })
  .catch((err) => console.error('[first-month-digest] failed to schedule repeatable job:', err));

// Partner engagement — daily sweep
const partnerEngagementWorker = new Worker(
  partnerEngagementQueue.name,
  async () => {
    console.log('[partner-engagement] sweeping partner statuses');
    await processPartnerEngagement();
  },
  { connection, concurrency: 1 },
);
partnerEngagementWorker.on('failed', (job, err) => {
  console.error(`[partner-engagement] failed ${job?.id}:`, err.message);
});
partnerEngagementQueue
  .add('sweep', {}, { repeat: { every: 24 * 60 * 60_000 }, jobId: 'partner-engagement-daily' })
  .catch((err) => console.error('[partner-engagement] failed to schedule repeatable job:', err));

// Segment alerts — sweep every 15 min for membership changes
const segmentAlertWorker = new Worker(
  segmentAlertQueue.name,
  async () => {
    console.log('[segment-alert] sweeping alert-enabled segments');
    await processSegmentAlerts();
  },
  { connection, concurrency: 1 },
);
segmentAlertWorker.on('failed', (job, err) => {
  console.error(`[segment-alert] failed ${job?.id}:`, err.message);
});
segmentAlertQueue
  .add('sweep', {}, { repeat: { every: 15 * 60_000 }, jobId: 'segment-alert-sweep' })
  .catch((err) => console.error('[segment-alert] failed to schedule repeatable job:', err));

// Ack escalation — sweep every 30 min for passed deadlines
const ackEscalationBullQueue = new BullQueue('ack-escalation', { connection });
const ackEscalationWorker = new Worker(
  'ack-escalation',
  async () => {
    await processAckEscalation();
  },
  { connection, concurrency: 1 },
);
ackEscalationWorker.on('failed', (job, err) => {
  console.error(`[ack-escalation] failed ${job?.id}:`, err.message);
});
ackEscalationBullQueue
  .add('sweep', {}, { repeat: { every: 30 * 60_000 }, jobId: 'ack-escalation-sweep' })
  .catch((err) => console.error('[ack-escalation] failed to schedule repeatable job:', err));

// ── Outbound webhook delivery worker ─────────────────────────────────────────
const webhookDeliveryWorker = new Worker<WebhookDeliveryJob>(
  webhookDeliveryQueue.name,
  async (job) => {
    console.log(`[webhook-delivery] deliveryId=${job.data.deliveryId}`);
    await processWebhookDelivery(job.data);
  },
  { connection, concurrency: 10 },
);
webhookDeliveryWorker.on('failed', (job, err) => {
  console.error(`[webhook-delivery] failed ${job?.id}:`, err.message);
});

// Deployment smoke test: answers pings sent by the API's /internal/smoke route. Off unless enabled.
const smokeWorker =
  process.env['SMOKE_TEST_ENABLED'] === 'true'
    ? new Worker<SmokePingJob>(smokeQueue.name, async (job) => processSmokePing(job.data), { connection })
    : undefined;

console.log(
  'worker started — queues: announcements, reminders, retry, discord-poll, endpoint-monitor, channel-health, sandbox-setup, approval-escalation, crm-sync, correction, scheduled-reports, first-month-digest, partner-engagement, ack-escalation, webhook-delivery',
);
