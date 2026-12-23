import { and, eq, inArray } from 'drizzle-orm';
import { announcementAckConfigs, announcementAcks, partners } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';
import { announcementIdInOrg } from './announcements.js';

export type AckConfigValues = {
  intervalHours: number;
  deadlineAt: Date;
  maxReminders: number;
  allowExtension: boolean;
};

export async function upsertAckConfig(db: Db, orgId: string, announcementId: string, values: AckConfigValues) {
  const [config] = await db
    .insert(announcementAckConfigs)
    .values({ announcementId, orgId, ...values, status: 'active' })
    .onConflictDoUpdate({
      target: announcementAckConfigs.announcementId,
      set: { ...values, updatedAt: new Date() },
    })
    .returning();
  return config;
}

export async function getAckConfig(db: Db, orgId: string, announcementId: string) {
  return db.query.announcementAckConfigs.findFirst({
    where: and(eq(announcementAckConfigs.announcementId, announcementId), eq(announcementAckConfigs.orgId, orgId)),
  });
}

/** Returns whether a config existed. */
export async function endAckConfig(db: Db, orgId: string, announcementId: string): Promise<boolean> {
  const updated = await db
    .update(announcementAckConfigs)
    .set({ status: 'ended', updatedAt: new Date() })
    .where(and(eq(announcementAckConfigs.announcementId, announcementId), eq(announcementAckConfigs.orgId, orgId)))
    .returning({ id: announcementAckConfigs.id });
  return updated.length > 0;
}

// Confirmation rows have no organisation column: callers check the announcement's organisation first.

export async function getAckForPartner(db: Db, announcementId: string, partnerId: string) {
  return db.query.announcementAcks.findFirst({
    where: and(eq(announcementAcks.announcementId, announcementId), eq(announcementAcks.partnerId, partnerId)),
  });
}

export async function markAckDone(db: Db, ackId: string) {
  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: new Date(), platform: 'manual' })
    .where(eq(announcementAcks.id, ackId));
}

export async function markAckRemoved(db: Db, ackId: string) {
  await db
    .update(announcementAcks)
    .set({ status: 'removed' as string })
    .where(eq(announcementAcks.id, ackId));
}

/** Raises the nudge count by one, which signals the worker to send a reminder to this partner. */
export async function nudgeAck(db: Db, ackId: string, currentNudgeCount: number | null) {
  await db
    .update(announcementAcks)
    .set({ nudgeCount: (currentNudgeCount ?? 0) + 1 })
    .where(eq(announcementAcks.id, ackId));
}

export async function listPendingAcks(db: Db, announcementId: string) {
  return db
    .select({ id: announcementAcks.id, nudgeCount: announcementAcks.nudgeCount })
    .from(announcementAcks)
    .where(
      and(
        eq(announcementAcks.announcementId, announcementId),
        inArray(announcementAcks.status, ['pending', 'extended']),
      ),
    );
}

export async function listAcksForExport(db: Db, announcementId: string) {
  return db
    .select({
      partnerId: announcementAcks.partnerId,
      channelLabel: announcementAcks.channelLabel,
      status: announcementAcks.status,
      acknowledgedAt: announcementAcks.acknowledgedAt,
      platform: announcementAcks.platform,
      nudgeCount: announcementAcks.nudgeCount,
      createdAt: announcementAcks.createdAt,
    })
    .from(announcementAcks)
    .where(eq(announcementAcks.announcementId, announcementId));
}

/** Names for partner ids that came from an organisation's own confirmations. */
export async function listPartnerNamesByIds(db: Db, orgId: string, partnerIds: string[]) {
  return db
    .select({ id: partners.id, name: partners.name })
    .from(partners)
    .where(and(eq(partners.orgId, orgId), inArray(partners.id, partnerIds)));
}

export async function deleteConfirmationRows(db: Db | Tx, orgId: string, announcementId: string) {
  await db
    .delete(announcementAcks)
    .where(
      and(
        eq(announcementAcks.announcementId, announcementId),
        inArray(announcementAcks.announcementId, announcementIdInOrg(db, orgId, announcementId)),
      ),
    );
}
