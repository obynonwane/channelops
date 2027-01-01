import { Queue } from 'bullmq';
import { WAL_SEND_QUEUE } from '../lib/whatsapp-linked/keys.js';

const connection = { url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' };

// Announcement dispatch: one job per announcement after approval/scheduling
export const announcementQueue = new Queue('announcements', { connection });

// Reminder scheduler: recurring jobs per reminder_config
export const reminderQueue = new Queue('reminders', { connection });

// Delivery retry: re-queued by the dispatcher on transient failures
export const retryQueue = new Queue('delivery-retry', { connection });

// Discord channel polling — compensates for Discord's lack of HTTP push webhooks
export const discordPollQueue = new Queue('discord-poll', { connection });

// Endpoint health monitor checks — one job per monitor per interval
export const endpointMonitorQueue = new Queue('endpoint-monitor', { connection });

// Channel connectivity health checks — one job per channel per hour
export const channelHealthQueue = new Queue('channel-health', { connection });

// Sandbox auto-creation — triggered when a platform connection is first created
export const sandboxSetupQueue = new Queue('sandbox-setup', { connection });

// Approval escalation — sweep every 15 min for stuck pending_approval announcements
export const approvalEscalationQueue = new Queue('approval-escalation', { connection });

// Per-channel dispatch — used for local-time scheduling (each channel gets a delayed job)
export const channelDispatchQueue = new Queue('channel-dispatch', { connection });

// Ack polling — polls Slack reactions + sends overdue nudge emails (every 30 min)
export const ackPollQueue = new Queue('ack-poll', { connection });
export const heldSendsQueue = new Queue('held-sends', { connection });
export const emailDeliverabilityQueue = new Queue('email-deliverability', { connection });
export const billingRunQueue = new Queue('billing-run', { connection });
export const allowanceResetQueue = new Queue('allowance-reset', { connection });

// CRM sync — triggered manually or on schedule, one job per org per provider
export const crmSyncQueue = new Queue('crm-sync', { connection });

// CRM sync sweep — runs every 6 hours, enqueues a crm-sync job per active connection
export const crmSyncSweepQueue = new Queue('crm-sync-sweep', { connection });

// Autopilot draft — Claude creates an announcement draft from an inbound trigger payload
export const autopilotDraftQueue = new Queue('autopilot-draft', { connection });

// Trial notifications — daily sweep for expiring / expired trials
export const trialNotificationsQueue = new Queue('trial-notifications', { connection });

// Owner succession — runs daily; alerts oldest admin if org owner is inactive for 7+ days
export const ownerSuccessionQueue = new Queue('owner-succession', { connection });

// Correction dispatch — one job per correction, fans out to all channels
export const correctionQueue = new Queue('correction', { connection });

// Scheduled reports — daily sweep, emails CSV/PDF to configured recipients
export const scheduledReportsQueue = new Queue('scheduled-reports', { connection });

// First-month digest — daily sweep, sends 30-day summary email to new org owners
export const firstMonthDigestQueue = new Queue('first-month-digest', { connection });

// Partner engagement — daily sweep, detects 60/90-day inactive partners
export const partnerEngagementQueue = new Queue('partner-engagement', { connection });

// Segment alerts — sweep every 15 min for membership changes in alert-enabled segments
export const segmentAlertQueue = new Queue('segment-alert', { connection });

// Outbound webhook delivery — BullMQ-backed retry (immediate → 10 min → 1 hr → 6 hr)
export const webhookDeliveryQueue = new Queue('webhook-delivery', { connection });

// SMS number expiry — daily sweep, releases expired dedicated numbers via Twilio
export const smsNumberExpiryQueue = new Queue('sms-number-expiry', { connection });

// Deployment smoke test: a no-side-effect ping answered by processSmokePing.
export const smokeQueue = new Queue('smoke-ping', { connection });

// Linked WhatsApp sends: one job per message, taken by the whatsapp-linked process
export const walSendQueue = new Queue(WAL_SEND_QUEUE, { connection });
