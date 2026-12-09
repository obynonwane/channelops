/**
 * Announcement service — core business logic.
 * Routes call this; this calls repositories + formatter + dispatcher.
 */

import { parseDesignated } from '../lib/space-access.js';
import { eq, and, gte, count } from 'drizzle-orm';
import crypto from 'node:crypto';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';
import {
  createAnnouncement,
  updateAnnouncementStatus,
  upsertVariant,
  getVariants,
  getAnnouncement,
} from '../repositories/announcements.js';
import { getChannelsBySpace } from '../repositories/channels.js';
import { initDeliveryRows } from '../repositories/delivery.js';
import { formatForPlatforms } from './formatter.js';
import { dispatchAnnouncement } from './dispatcher.js';
import {
  orgs,
  frequencyLog,
  partners,
  spaces,
  users,
  approvalVotes,
  announcements,
  announcementAcks,
  platformConnections,
  smsCreditAccounts,
  variants,
  getSystemSetting,
} from '../db/index.js';
import { sendPushToOrg } from '../lib/push-notify.js';
import { checkWaCredits } from './wa-credits.js';
import type { WaCategory } from './wa-credits.js';
import { checkLineCredits } from './line-credits.js';
import { checkViberCredits } from './viber-credits.js';
import type { ViberCategory } from './viber-classifier.js';
import { checkEmailQuota, recordEmailSends } from './email-quota.js';
import { webAppUrl } from '../lib/web-url.js';

async function notifyAdminsUrgent(db: Db, orgId: string, announcementId: string, title: string) {
  const resendKey = process.env['RESEND_API_KEY'];
  if (!resendKey) return;

  const admins = await db.query.users.findMany({
    where: and(eq(users.orgId, orgId)),
    columns: { email: true, name: true, orgRole: true },
  });
  const targets = admins.filter((u) => u.orgRole === 'org_owner' || u.orgRole === 'org_admin');
  const appUrl = webAppUrl('https://app.channelops.io');

  await Promise.all(
    targets.map((t) =>
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
          to: t.email,
          subject: `🚨 URGENT approval needed — "${title}"`,
          html: `<p>Hi ${t.name},</p>
<p>An urgent announcement <strong>"${title}"</strong> is waiting for your immediate approval.</p>
<p><a href="${appUrl}/announcements/${announcementId}">Review and approve now →</a></p>`,
        }),
      }).catch(() => {
        /* non-fatal */
      }),
    ),
  );
}

export async function createDraft(
  db: Db,
  data: {
    orgId: string;
    spaceId: string;
    title: string;
    source: string;
    createdBy: string;
    sendAt?: Date;
    emailSubject?: string;
    emailDomainId?: string;
    attachmentUrls?: string[];
  },
) {
  return createAnnouncement(db, data);
}

/**
 * Format the announcement source for all platforms that have channels in the space.
 * Creates/updates variants rows.
 */
export async function formatAnnouncement(db: Db, id: string, orgId: string): Promise<{ platforms: Platform[] }> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'draft') {
    throw new Error('Can only format announcements in draft status');
  }

  // Discover which platforms have channels in the space.
  const channels = await getChannelsBySpace(db, announcement.spaceId, orgId);
  const platforms = [...new Set(channels.map((ch) => ch.platform))] as Platform[];

  if (platforms.length === 0) {
    throw new Error('No channels connected to this space');
  }

  // Format in parallel.
  const results = await formatForPlatforms(announcement.source, announcement.title, platforms);

  // Persist variants.
  for (const result of results) {
    await upsertVariant(db, id, result.platform, result.payload);
  }

  return { platforms };
}

/**
 * Send to test channels immediately (env='test').
 * Does not change announcement status.
 */
export async function testSendAnnouncement(db: Db, id: string, orgId: string): Promise<{ jobId: string }> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');

  const existing = await getVariants(db, id);
  if (existing.length === 0) {
    throw new Error('Format the announcement before sending a test');
  }

  // Ensure delivery rows exist for test channels.
  const testChannels = await getChannelsBySpace(db, announcement.spaceId, orgId, 'test');
  if (testChannels.length === 0) {
    throw new Error('No test channels configured in this space');
  }
  await initDeliveryRows(
    db,
    id,
    testChannels.map((ch) => ch.id),
  );

  const jobId = await dispatchAnnouncement(id, 'test');
  return { jobId };
}

/**
 * Submit for approval (or send immediately if approval_mode is off).
 */
export async function submitAnnouncement(
  db: Db,
  id: string,
  orgId: string,
  spaceApprovalMode: boolean,
  opts?: { urgent?: boolean; escalationTimeoutHours?: number; escalationAction?: string },
): Promise<{ status: string }> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'draft') {
    throw new Error('Only drafts can be submitted');
  }

  const existing = await getVariants(db, id);
  if (existing.length === 0) {
    throw new Error('Format the announcement before submitting');
  }

  if (spaceApprovalMode) {
    // Persist urgent + escalation settings onto the announcement
    const extra: Record<string, unknown> = {};
    if (opts?.urgent !== undefined) extra['urgent'] = opts.urgent;
    if (opts?.escalationTimeoutHours !== undefined) extra['escalationTimeoutHours'] = opts.escalationTimeoutHours;
    if (opts?.escalationAction !== undefined) extra['escalationAction'] = opts.escalationAction;

    if (Object.keys(extra).length > 0) {
      await db
        .update(announcements)
        .set(extra)
        .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId)));
    }

    const updated = await updateAnnouncementStatus(db, id, orgId, 'pending_approval');

    // Push notification to all org members with subscriptions
    const appUrl = webAppUrl('https://app.channelops.io');
    sendPushToOrg(orgId, {
      title: 'Approval needed',
      body: `"${announcement.title}" is waiting for your review.`,
      url: `${appUrl}/announcements/${id}`,
    }).catch(() => {});

    // Urgent flag: notify all org admins immediately via email too
    if (opts?.urgent) {
      await notifyAdminsUrgent(db, orgId, id, announcement.title);
    }

    return { status: updated.status };
  }

  // No approval — go straight to send.
  return approveAndSend(db, id, orgId, orgId /* approvedBy = system */);
}

/**
 * Cast an approval vote. If quorum is reached, enqueues the announcement for send.
 * Returns the current vote tally and whether quorum was reached.
 */
export async function castApprovalVote(
  db: Db,
  id: string,
  orgId: string,
  cast: { approverId: string; vote: 'approved' | 'rejected'; note?: string | undefined },
): Promise<{
  status: string;
  vote: string;
  approvedCount: number;
  quorum: number;
  warnings?: string[];
}> {
  const { approverId, vote, note } = cast;
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'pending_approval') {
    throw new Error(`Cannot vote on an announcement with status "${announcement.status}"`);
  }

  // Load space quorum config
  const space = await db.query.spaces.findFirst({
    where: eq(spaces.id, announcement.spaceId),
    columns: { approvalQuorum: true, approvalDesignated: true },
  });
  const quorum = space?.approvalQuorum ?? 1;

  // Check approver is designated (if a designated list exists)
  const designated = parseDesignated(space?.approvalDesignated ?? null);
  if (designated && !designated.includes(approverId)) {
    throw new Error('You are not a designated approver for this space');
  }

  // Upsert vote (ON CONFLICT replaces prior vote from same approver)
  await db
    .insert(approvalVotes)
    .values({ announcementId: id, approverId, vote, note })
    .onConflictDoUpdate({
      target: [approvalVotes.announcementId, approvalVotes.approverId],
      set: { vote, note, votedAt: new Date() },
    });

  if (vote === 'rejected') {
    await updateAnnouncementStatus(db, id, orgId, 'draft');
    return { status: 'draft', vote: 'rejected', approvedCount: 0, quorum };
  }

  // Count approved votes
  const [row] = await db
    .select({ n: count() })
    .from(approvalVotes)
    .where(and(eq(approvalVotes.announcementId, id), eq(approvalVotes.vote, 'approved')));
  const approvedCount = Number(row?.n ?? 0);

  if (approvedCount >= quorum) {
    const result = await approveAndSend(db, id, orgId, approverId);
    return {
      status: result.status,
      vote: 'approved',
      approvedCount,
      quorum,
      ...(result.warnings && { warnings: result.warnings }),
    };
  }

  return { status: 'pending_quorum', vote: 'approved', approvedCount, quorum };
}

/**
 * Approve a pending announcement and enqueue it for sending.
 * Returns a status and any frequency warnings.
 */
export async function approveAndSend(
  db: Db,
  id: string,
  orgId: string,
  approvedBy: string,
): Promise<{ status: string; warnings?: string[] }> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');

  const allowedStatuses = ['pending_approval', 'draft'];
  if (!allowedStatuses.includes(announcement.status)) {
    throw new Error(`Cannot approve an announcement with status "${announcement.status}"`);
  }

  // ── Emergency stop gate ──────────────────────────────────────────────────────
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: {
      emergencyStopActive: true,
      freqWarnWeekly: true,
      freqBlockWeekly: true,
      plan: true,
      trialEndsAt: true,
      stripeSubscriptionStatus: true,
    },
  });
  if (org?.emergencyStopActive) {
    throw new Error('All outbound sends are paused. Deactivate the emergency stop before sending.');
  }

  // ── Trial expiry gate ────────────────────────────────────────────────────────
  if (org?.plan === 'trial') {
    const activeSubscription = org.stripeSubscriptionStatus === 'active' || org.stripeSubscriptionStatus === 'trialing';
    const trialExpired = org.trialEndsAt != null && org.trialEndsAt < new Date();
    if (trialExpired && !activeSubscription) {
      throw new Error('Your 14-day trial has ended. Subscribe to a plan to continue sending.');
    }
  }

  // ── Frequency capping ────────────────────────────────────────────────────────
  const liveChannels = await getChannelsBySpace(db, announcement.spaceId, orgId, 'live');
  const partnerIds = [...new Set(liveChannels.map((ch) => ch.partnerId).filter((p): p is string => p != null))];

  const warnings: string[] = [];
  const freqWindowDaysStr = await getSystemSetting('freq_cap_window_days');
  const freqWindowDays = parseInt(freqWindowDaysStr, 10) || 7;
  const sevenDaysAgo = new Date(Date.now() - freqWindowDays * 24 * 60 * 60 * 1000);

  for (const partnerId of partnerIds) {
    const [row] = await db
      .select({ n: count() })
      .from(frequencyLog)
      .where(and(eq(frequencyLog.partnerId, partnerId), gte(frequencyLog.sentAt, sevenDaysAgo)));
    const n = Number(row?.n ?? 0);

    if (org?.freqBlockWeekly != null && n >= org.freqBlockWeekly) {
      const partner = await db.query.partners.findFirst({
        where: eq(partners.id, partnerId),
        columns: { name: true },
      });
      throw new Error(
        `Partner "${partner?.name ?? partnerId}" has reached the weekly send limit (${org.freqBlockWeekly}). Remove them or raise the limit.`,
      );
    }

    if (org?.freqWarnWeekly != null && n >= org.freqWarnWeekly) {
      const partner = await db.query.partners.findFirst({
        where: eq(partners.id, partnerId),
        columns: { name: true },
      });
      warnings.push(
        `Partner "${partner?.name ?? partnerId}" has received ${n} messages this week (warn threshold: ${org.freqWarnWeekly}).`,
      );
    }
  }

  const now = new Date();
  const sendAt = announcement.sendAt;
  const isScheduled = sendAt != null && sendAt > now;

  const newStatus = isScheduled ? 'scheduled' : 'sending';
  await updateAnnouncementStatus(db, id, orgId, newStatus, { approvedBy });

  // ── SMS credit pre-flight gate ───────────────────────────────────────────────
  // Count credits-path SMS channels (no BYOK accountSid). Must have enough credits
  // before queuing — otherwise the send fan-out would partially succeed and leave
  // a mix of sent + failed rows with no clean recovery path.
  const smsChannels = liveChannels.filter((ch) => ch.platform === 'sms');
  if (smsChannels.length > 0) {
    let creditsNeeded = 0;
    for (const ch of smsChannels) {
      const conn = await db.query.platformConnections.findFirst({
        where: eq(platformConnections.id, ch.platformConnectionId),
        columns: { meta: true },
      });
      const meta = conn?.meta as Record<string, unknown> | null;
      if (!meta?.['accountSid']) creditsNeeded++;
    }
    if (creditsNeeded > 0) {
      const acct = await db.query.smsCreditAccounts.findFirst({
        where: eq(smsCreditAccounts.orgId, orgId),
        columns: { balance: true },
      });
      const balance = acct?.balance ?? 0;
      if (balance < creditsNeeded) {
        throw new Error(
          `Insufficient SMS credits. You need ${creditsNeeded} credit${creditsNeeded !== 1 ? 's' : ''} to reach all ${creditsNeeded} SMS contact${creditsNeeded !== 1 ? 's' : ''}, but your balance is ${balance}. Top up in Settings → SMS Credits.`,
        );
      }
    }
  }

  // ── WhatsApp credit pre-flight gate ─────────────────────────────────────────
  const waChannels = liveChannels.filter((ch) => ch.platform === 'whatsapp');
  if (waChannels.length > 0) {
    const waVariant = await db.query.variants.findFirst({
      where: and(eq(variants.announcementId, id), eq(variants.platform, 'whatsapp')),
      columns: { waCategory: true },
    });
    const waCategory = (waVariant?.waCategory ?? 'marketing') as WaCategory;
    await checkWaCredits(db, orgId, waChannels, waCategory);
  }

  // ── Viber credit pre-flight gate ─────────────────────────────────────────────
  const viberChannels = liveChannels.filter((ch) => ch.platform === 'viber');
  if (viberChannels.length > 0) {
    const viberVariant = await db.query.variants.findFirst({
      where: and(eq(variants.announcementId, id), eq(variants.platform, 'viber')),
      columns: { viberCategory: true },
    });
    const viberCategory = (viberVariant?.viberCategory ?? 'promotional') as ViberCategory;
    await checkViberCredits(db, orgId, viberChannels, viberCategory);
  }

  // ── LINE credit pre-flight gate ──────────────────────────────────────────────
  const lineChannels = liveChannels.filter((ch) => ch.platform === 'line');
  if (lineChannels.length > 0) {
    await checkLineCredits(db, orgId, lineChannels.length);
  }

  // ── Email quota pre-flight gate ───────────────────────────────────────────────
  const emailChannels = liveChannels.filter((ch) => ch.platform === 'email');
  if (emailChannels.length > 0) {
    await checkEmailQuota(db, orgId, emailChannels.length);
  }

  // Prepare delivery rows for live channels.
  await initDeliveryRows(
    db,
    id,
    liveChannels.map((ch) => ch.id),
  );

  // The send reads its partner's token, so the rows must exist before it is queued.
  if (announcement.requestAck) {
    const rows = liveChannels
      .filter((ch) => ch.partnerId)
      .map((ch) => ({
        announcementId: id,
        partnerId: ch.partnerId!,
        channelId: ch.id,
        ackToken: crypto.randomBytes(16).toString('hex'),
      }));
    if (rows.length > 0) await db.insert(announcementAcks).values(rows).onConflictDoNothing(); // one row per partner per announcement
  }

  const delayMs = isScheduled ? sendAt!.getTime() - now.getTime() : 0;
  await dispatchAnnouncement(id, 'live', delayMs > 0 ? delayMs : undefined);

  // Record email sends against the org's monthly quota (fire-and-forget on error)
  if (emailChannels.length > 0) {
    recordEmailSends(db, orgId, emailChannels.length).catch(() => void 0);
  }

  return { status: newStatus, ...(warnings.length > 0 && { warnings }) };
}

/**
 * Reject a pending_approval announcement — moves it back to draft.
 * @deprecated Use castApprovalVote with vote='rejected' for quorum-aware flow.
 */
export async function rejectAnnouncement(db: Db, id: string, orgId: string, _note?: string): Promise<void> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'pending_approval') {
    throw new Error('Only announcements pending approval can be rejected');
  }
  await updateAnnouncementStatus(db, id, orgId, 'draft');
}

/**
 * Cancel a scheduled announcement.
 */
export async function cancelAnnouncement(db: Db, id: string, orgId: string): Promise<void> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'scheduled') {
    throw new Error('Only scheduled announcements can be cancelled');
  }
  await updateAnnouncementStatus(db, id, orgId, 'cancelled');
}
