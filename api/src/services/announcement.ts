/**
 * Announcement service — core business logic.
 * Routes call this; this calls repositories + formatter + dispatcher.
 */

import { eq, and, gte, count } from 'drizzle-orm';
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
import { orgs, frequencyLog, partners } from '../db/index.js';

export async function createDraft(
  db: Db,
  data: {
    orgId: string;
    spaceId: string;
    title: string;
    source: string;
    createdBy: string;
    sendAt?: Date;
  }
) {
  return createAnnouncement(db, data);
}

/**
 * Format the announcement source for all platforms that have channels in the space.
 * Creates/updates variants rows.
 */
export async function formatAnnouncement(
  db: Db,
  id: string,
  orgId: string
): Promise<{ platforms: Platform[] }> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'draft') {
    throw new Error('Can only format announcements in draft status');
  }

  // Discover which platforms have channels in the space.
  const channels = await getChannelsBySpace(db, announcement.spaceId, orgId);
  const platforms = [...new Set(channels.map(ch => ch.platform))] as Platform[];

  if (platforms.length === 0) {
    throw new Error('No channels connected to this space');
  }

  // Format in parallel.
  const results = await formatForPlatforms(
    announcement.source,
    announcement.title,
    platforms
  );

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
export async function testSendAnnouncement(
  db: Db,
  id: string,
  orgId: string
): Promise<{ jobId: string }> {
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
  await initDeliveryRows(db, id, testChannels.map(ch => ch.id));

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
  spaceApprovalMode: boolean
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
    const updated = await updateAnnouncementStatus(db, id, orgId, 'pending_approval');
    return { status: updated.status };
  }

  // No approval — go straight to send.
  return approveAndSend(db, id, orgId, orgId /* approvedBy = system */);
}

/**
 * Approve a pending announcement and enqueue it for sending.
 * Returns a status and any frequency warnings.
 */
export async function approveAndSend(
  db: Db,
  id: string,
  orgId: string,
  approvedBy: string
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
    columns: { emergencyStopActive: true, freqWarnWeekly: true, freqBlockWeekly: true },
  });
  if (org?.emergencyStopActive) {
    throw new Error('All outbound sends are paused. Deactivate the emergency stop before sending.');
  }

  // ── Frequency capping ────────────────────────────────────────────────────────
  const liveChannels = await getChannelsBySpace(db, announcement.spaceId, orgId, 'live');
  const partnerIds = [...new Set(liveChannels.map(ch => ch.partnerId).filter((p): p is string => p != null))];

  const warnings: string[] = [];
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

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
        `Partner "${partner?.name ?? partnerId}" has reached the weekly send limit (${org.freqBlockWeekly}). Remove them or raise the limit.`
      );
    }

    if (org?.freqWarnWeekly != null && n >= org.freqWarnWeekly) {
      const partner = await db.query.partners.findFirst({
        where: eq(partners.id, partnerId),
        columns: { name: true },
      });
      warnings.push(
        `Partner "${partner?.name ?? partnerId}" has received ${n} messages this week (warn threshold: ${org.freqWarnWeekly}).`
      );
    }
  }

  const now = new Date();
  const sendAt = announcement.sendAt;
  const isScheduled = sendAt != null && sendAt > now;

  const newStatus = isScheduled ? 'scheduled' : 'sending';
  await updateAnnouncementStatus(db, id, orgId, newStatus, { approvedBy });

  // Prepare delivery rows for live channels.
  await initDeliveryRows(db, id, liveChannels.map(ch => ch.id));

  const delayMs = isScheduled ? sendAt!.getTime() - now.getTime() : 0;
  await dispatchAnnouncement(id, 'live', delayMs > 0 ? delayMs : undefined);

  return { status: newStatus, ...(warnings.length > 0 && { warnings }) };
}

/**
 * Reject a pending_approval announcement — moves it back to draft.
 */
export async function rejectAnnouncement(
  db: Db,
  id: string,
  orgId: string
): Promise<void> {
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
export async function cancelAnnouncement(
  db: Db,
  id: string,
  orgId: string
): Promise<void> {
  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) throw new Error('Announcement not found');
  if (announcement.status !== 'scheduled') {
    throw new Error('Only scheduled announcements can be cancelled');
  }
  await updateAnnouncementStatus(db, id, orgId, 'cancelled');
}
