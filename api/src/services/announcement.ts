/**
 * Announcement service — core business logic.
 * Routes call this; this calls repositories + formatter + dispatcher.
 */

import { parseDesignated } from '../lib/space-access.js';
import { eq, and, gte, count } from 'drizzle-orm';
import crypto from 'node:crypto';
import type { Db } from '../db/index.js';
import type { MergeFieldSources } from '../db/schema.js';
import type { Platform } from '../types/index.js';
import {
  createAnnouncement,
  updateAnnouncementStatus,
  upsertVariant,
  getVariants,
  getAnnouncement,
  deleteVariants,
  leaveScheduled,
} from '../repositories/announcements.js';
import { deleteApprovalVotes } from '../repositories/approval-votes.js';
import { deleteConfirmationRows } from '../repositories/ack-configs.js';
import { saveVersion } from '../repositories/announcement-versions.js';
import { getChannelsBySpace } from '../repositories/channels.js';
import { initDeliveryRows, deleteDeliveryRows } from '../repositories/delivery.js';
import { assertRecipientsReady, platformsToPreview } from './announcement-recipients.js';
import { assertViaReady } from './via-connections.js';
import { formatForPlatforms } from './formatter.js';
import { blocksForOtherPlatforms } from './email-design/blocks.js';
import { readSnapshot } from './email-design/shells.js';
import { formatFixed } from './format-fixed.js';
import { assertDesignedEmailFits, refreshEmailDesign } from './announcement-design.js';
import type { EmailDesignSnapshot } from './email-design/schema.js';
import { dispatchAnnouncement, removeScheduledJob } from './dispatcher.js';
import { assertCanSend } from './can-send.js';
import { HELD_TYPES, placeHolds, releaseHolds } from './credit-holds.js';
import { assertPayerCanCover, creditsEnforced, payerOf } from './send-credits.js';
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
  variants,
  getSystemSetting,
} from '../db/index.js';
import { sendPushToOrg } from '../lib/push-notify.js';
import { webAppUrl } from '../lib/web-url.js';
import { emailConfigured, sendEmail } from './mailer.js';
import { urgentApprovalEmail } from './email-templates.js';

/** One confirmation per partner, and one per channel that has no partner (the channel confirms for itself). */
export function confirmationRows(
  announcementId: string,
  liveChannels: { id: string; name: string; partnerId: string | null }[],
) {
  return liveChannels.map((ch) => ({
    announcementId,
    partnerId: ch.partnerId,
    channelId: ch.id,
    channelLabel: ch.partnerId ? null : ch.name,
    ackToken: crypto.randomBytes(16).toString('hex'),
  }));
}

async function notifyAdminsUrgent(db: Db, orgId: string, announcementId: string, title: string) {
  if (!emailConfigured()) return;

  const admins = await db.query.users.findMany({
    where: and(eq(users.orgId, orgId)),
    columns: { email: true, name: true, orgRole: true },
  });
  const targets = admins.filter((u) => u.orgRole === 'org_owner' || u.orgRole === 'org_admin');
  const appUrl = webAppUrl('https://app.channelops.io');

  await Promise.all(
    targets.map((t) =>
      sendEmail({
        to: t.email,
        subject: `🚨 URGENT approval needed — "${title}"`,
        html: urgentApprovalEmail({
          adminName: t.name,
          announcementTitle: title,
          announcementUrl: `${appUrl}/announcements/${announcementId}`,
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
    emailDesign?: EmailDesignSnapshot;
    emailDesignId?: string;
    attachmentUrls?: string[];
    viaConnections?: Record<string, string> | undefined;
    mergeFields?: MergeFieldSources;
  },
) {
  return createAnnouncement(db, { ...data, payerUserId: data.createdBy });
}

async function draftToPreview(db: Db, id: string, orgId: string) {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'draft') throw new Error('Can only format announcements in draft status');
  const platforms = (await platformsToPreview(db, orgId, announcement)) as Platform[];
  if (platforms.length === 0) {
    throw new Error('There is no channel to send to yet. Connect one under Settings → Integrations.');
  }
  return { announcement, platforms };
}

/**
 * Build one Preview per platform that has a channel to send to, from the customer's own text by fixed rules.
 * No AI is involved, so this costs nothing and works without an AI key.
 */
export async function formatAnnouncement(db: Db, id: string, orgId: string): Promise<{ platforms: Platform[] }> {
  const { announcement, platforms } = await draftToPreview(db, id, orgId);
  const snapshot = readSnapshot(announcement.emailDesign);
  const extra = snapshot ? blocksForOtherPlatforms(snapshot.design.blocks) : '';
  const otherSource = extra ? `${announcement.source}\n\n${extra}` : announcement.source;
  for (const platform of platforms) {
    const source = platform === 'email' ? announcement.source : otherSource;
    await upsertVariant(db, id, platform, formatFixed(source, platform, announcement.title).payload);
  }
  await refreshEmailDesign(db, announcement, true);
  return { platforms };
}

class ImproveUnavailable extends Error {}

/**
 * Ask the AI for its version of the message on each platform. Nothing is saved: the customer chooses what to use.
 * The batch costs one price, given back when the AI returned nothing.
 */
export async function improveAnnouncement(
  db: Db,
  id: string,
  orgId: string,
): Promise<{ platforms: { platform: Platform; text: string }[] }> {
  const { announcement, platforms } = await draftToPreview(db, id, orgId);
  if (!process.env['ANTHROPIC_API_KEY']) {
    throw new ImproveUnavailable('AI is not set up for this workspace yet. You can send your message as it is.');
  }
  const results = await formatForPlatforms(announcement.source, announcement.title, platforms, {
    db,
    orgId,
    userId: payerOf(announcement),
  });
  const improved = results.filter((r) => !r.fellBack).map((r) => ({ platform: r.platform, text: r.text }));
  if (improved.length === 0) {
    throw new ImproveUnavailable('We could not improve the message right now. You can send it as it is.');
  }
  return { platforms: improved };
}

/** Use the given text as this platform's Preview, which is how the customer picks the improved version. */
export async function setPreviewText(
  db: Db,
  id: string,
  orgId: string,
  platform: Platform,
  text: string,
): Promise<void> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'draft') throw new Error('Can only change the preview of a draft');
  const preview = (await getVariants(db, id)).find((v) => v.platform === platform);
  if (!preview) throw new Error('There is no preview for that platform');
  await upsertVariant(db, id, platform, { ...(preview.payload as Record<string, unknown>), text });
}

/**
 * Send to test channels immediately (env='test').
 * Does not change announcement status.
 */
export async function testSendAnnouncement(db: Db, id: string, orgId: string): Promise<{ jobId: string }> {
  await assertCanSend(db, orgId);
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');

  const existing = await getVariants(db, id);
  if (existing.length === 0) {
    throw new Error('Format the announcement before sending a test');
  }
  await assertDesignedEmailFits(db, announcement);

  // Ensure delivery rows exist for test channels.
  const testChannels = await getChannelsBySpace(db, announcement.spaceId, orgId, 'test');
  if (testChannels.length === 0) {
    throw new Error('Make one of your channels a test channel first.');
  }
  if (await creditsEnforced(db)) await assertPayerCanCover(db, announcement, testChannels);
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
  opts?: { urgent?: boolean; escalationTimeoutHours?: number; escalationAction?: string; sentBy?: string },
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
  await assertDesignedEmailFits(db, announcement);
  const recipients = await assertRecipientsReady(
    db,
    orgId,
    announcement,
    existing.map((v) => v.platform),
  );
  await assertViaReady(
    db,
    orgId,
    recipients.map((ch) => ch.id),
    announcement.viaConnections,
  );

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
  return approveAndSend(db, id, orgId, opts?.sentBy ?? null);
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
  approvedBy: string | null,
): Promise<{ status: string; warnings?: string[] }> {
  await assertCanSend(db, orgId);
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
    },
  });
  if (org?.emergencyStopActive) {
    throw new Error('All outbound sends are paused. Deactivate the emergency stop before sending.');
  }

  // ── Trial expiry gate ────────────────────────────────────────────────────────
  if (org?.plan === 'trial') {
    const trialExpired = org.trialEndsAt != null && org.trialEndsAt < new Date();
    if (trialExpired) {
      throw new Error('Your trial has ended. Subscribe in Settings → Billing to continue sending.');
    }
  }

  // ── Frequency capping ────────────────────────────────────────────────────────
  const liveChannels = await assertRecipientsReady(db, orgId, announcement, null);
  await assertViaReady(
    db,
    orgId,
    liveChannels.map((ch) => ch.id),
    announcement.viaConnections,
  );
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

  if (await creditsEnforced(db)) {
    if (isScheduled) {
      if (announcement.localTimeSend) await assertPayerCanCover(db, announcement, liveChannels);
      else {
        await assertPayerCanCover(db, announcement, liveChannels, HELD_TYPES);
        await placeHolds(db, announcement, liveChannels);
      }
    } else {
      await assertPayerCanCover(db, announcement, liveChannels);
    }
  }

  const newStatus = isScheduled ? 'scheduled' : 'sending';
  await updateAnnouncementStatus(db, id, orgId, newStatus, approvedBy ? { approvedBy } : undefined);

  // Prepare delivery rows for live channels.
  await initDeliveryRows(
    db,
    id,
    liveChannels.map((ch) => ch.id),
  );

  // The send reads its partner's token, so the rows must exist before it is queued.
  if (announcement.requestAck) {
    const rows = confirmationRows(id, liveChannels);
    if (rows.length > 0) await db.insert(announcementAcks).values(rows).onConflictDoNothing(); // one row per partner, and one per channel with no partner
  }

  const delayMs = isScheduled ? sendAt!.getTime() - now.getTime() : 0;
  await dispatchAnnouncement(id, 'live', delayMs > 0 ? delayMs : undefined, delayMs > 0 ? sendAt! : undefined);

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

export const NOT_SCHEDULED = 'Only a scheduled message can be stopped or edited.';

/**
 * Cancel a scheduled announcement.
 */
export async function cancelAnnouncement(db: Db, id: string, orgId: string): Promise<void> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  await db.transaction(async (tx) => {
    if (!(await leaveScheduled(tx, id, orgId, 'cancelled'))) throw new Error(NOT_SCHEDULED);
    await releaseHolds(tx, orgId, id);
  });
  await removeScheduledJob(id, announcement.sendAt);
}

/** Takes a scheduled announcement back to a draft: nothing is sent, credits are released and the send time is kept. */
export async function unscheduleAnnouncement(db: Db, id: string, orgId: string): Promise<void> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  await db.transaction(async (tx) => {
    if (!(await leaveScheduled(tx, id, orgId, 'draft'))) throw new Error(NOT_SCHEDULED);
    await releaseHolds(tx, orgId, id);
    await deleteDeliveryRows(tx, orgId, id);
    await deleteConfirmationRows(tx, orgId, id);
    await deleteApprovalVotes(tx, orgId, id);
  });
  await removeScheduledJob(id, announcement.sendAt);
}

type MessageChange = {
  orgId: string;
  userId: string;
  announcement: { id: string; source: string; title: string };
  source?: string | undefined;
  title?: string | undefined;
};

/** A changed message keeps the old text in the history and drops the previews, so the draft is previewed again before it is sent. */
export async function recordMessageChange(db: Db, change: MessageChange) {
  const { announcement } = change;
  const sourceChanged = change.source !== undefined && change.source !== announcement.source;
  const titleChanged = change.title !== undefined && change.title !== announcement.title;
  if (sourceChanged) {
    await saveVersion(db, change.orgId, {
      announcementId: announcement.id,
      source: announcement.source,
      savedBy: change.userId,
      saveType: 'auto',
    });
  }
  if (sourceChanged || titleChanged) await deleteVariants(db, announcement.id);
}
