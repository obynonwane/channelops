import { eq, and, desc, gte, inArray, count, ne } from 'drizzle-orm';
import { announcements, variants, deliveryLog, announcementAcks } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { AnnouncementStatus, Platform } from '../types/index.js';

export type NewAnnouncement = {
  orgId: string;
  spaceId: string;
  title: string;
  source: string;
  createdBy: string;
  payerUserId?: string;
  sendAt?: Date;
  emailSubject?: string;
  emailDomainId?: string;
  attachmentUrls?: string[];
};

export async function createAnnouncement(db: Db, data: NewAnnouncement) {
  const [row] = await db.insert(announcements).values(data).returning();
  if (!row) throw new Error('insert returned no rows');
  return row;
}

export async function getAnnouncement(db: Db, id: string, orgId: string) {
  return db.query.announcements.findFirst({
    where: and(eq(announcements.id, id), eq(announcements.orgId, orgId)),
  });
}

export async function listAnnouncements(db: Db, orgId: string, spaceId?: string) {
  const rows = await db.query.announcements.findMany({
    where: spaceId
      ? and(eq(announcements.orgId, orgId), eq(announcements.spaceId, spaceId))
      : eq(announcements.orgId, orgId),
    orderBy: [desc(announcements.createdAt)],
  });

  if (rows.length === 0) return rows.map((r) => ({ ...r, deliveredCount: 0, targetedCount: 0, confirmedCount: 0 }));

  const ids = rows.map((r) => r.id);

  const [deliveryRows, ackRows] = await Promise.all([
    db
      .select({ announcementId: deliveryLog.announcementId, status: deliveryLog.status, cnt: count() })
      .from(deliveryLog)
      .where(inArray(deliveryLog.announcementId, ids))
      .groupBy(deliveryLog.announcementId, deliveryLog.status),
    db
      .select({ announcementId: announcementAcks.announcementId, cnt: count() })
      .from(announcementAcks)
      .where(and(inArray(announcementAcks.announcementId, ids), eq(announcementAcks.status, 'acknowledged')))
      .groupBy(announcementAcks.announcementId),
  ]);

  const deliveredMap = new Map<string, number>();
  const targetedMap = new Map<string, number>();
  const confirmedMap = new Map<string, number>();
  for (const r of deliveryRows) {
    const id = r.announcementId ?? '';
    targetedMap.set(id, (targetedMap.get(id) ?? 0) + r.cnt);
    if (r.status === 'sent') deliveredMap.set(id, r.cnt);
  }
  for (const r of ackRows) confirmedMap.set(r.announcementId ?? '', r.cnt);

  return rows.map((r) => ({
    ...r,
    deliveredCount: deliveredMap.get(r.id) ?? 0,
    targetedCount: targetedMap.get(r.id) ?? 0,
    confirmedCount: confirmedMap.get(r.id) ?? 0,
  }));
}

export async function updateAnnouncement(
  db: Db,
  id: string,
  orgId: string,
  fields: {
    sendAt?: Date | null;
    source?: string;
    title?: string;
    trackLinks?: boolean;
    localTimeSend?: boolean;
    emailSubject?: string | null;
    emailDomainId?: string | null;
    attachmentUrls?: string[];
    requestAck?: boolean;
    ackDeadlineAt?: Date | null;
    updatedAt?: Date;
  },
) {
  const [row] = await db
    .update(announcements)
    .set({ ...fields, updatedAt: new Date() })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId)))
    .returning();
  if (!row) throw new Error('announcement not found');
  return row;
}

/** Deletes the announcement only while it is a draft; its previews, history and other rows go with it. */
export async function deleteDraftAnnouncement(db: Db, id: string, orgId: string): Promise<boolean> {
  const rows = await db
    .delete(announcements)
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId), eq(announcements.status, 'draft')))
    .returning({ id: announcements.id });
  return rows.length > 0;
}

export async function updateAnnouncementStatus(
  db: Db,
  id: string,
  orgId: string,
  status: AnnouncementStatus,
  extra?: { approvedBy?: string; sendAt?: Date | null },
) {
  const [row] = await db
    .update(announcements)
    .set({
      status,
      updatedAt: new Date(),
      ...(extra?.approvedBy !== undefined && { approvedBy: extra.approvedBy }),
      ...(extra?.sendAt !== undefined && { sendAt: extra.sendAt }),
    })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId)))
    .returning();
  if (!row) throw new Error('announcement not found');
  return row;
}

export async function upsertVariant(
  db: Db,
  announcementId: string,
  platform: Platform,
  payload: Record<string, unknown>,
) {
  const [row] = await db
    .insert(variants)
    .values({ announcementId, platform, payload })
    .onConflictDoUpdate({
      target: [variants.announcementId, variants.platform],
      set: { payload },
    })
    .returning();
  if (!row) throw new Error('upsert returned no rows');
  return row;
}

export async function deleteVariants(db: Db, announcementId: string) {
  await db.delete(variants).where(eq(variants.announcementId, announcementId));
}

export async function getVariants(db: Db, announcementId: string) {
  return db.query.variants.findMany({
    where: eq(variants.announcementId, announcementId),
  });
}

export async function getVariantForPlatform(db: Db, announcementId: string, platform: Platform) {
  return db.query.variants.findFirst({
    where: and(eq(variants.announcementId, announcementId), eq(variants.platform, platform)),
  });
}

/**
 * Up to `limit` acknowledgement times for an organisation's announcements (joined through announcements to filter by org).
 * No ordering, as in the route this came from: which rows are returned past `limit` is not defined.
 */
export async function listRecentAckTimes(db: Db, orgId: string, limit: number) {
  return db
    .select({ acknowledgedAt: announcementAcks.acknowledgedAt })
    .from(announcementAcks)
    .innerJoin(announcements, eq(announcements.id, announcementAcks.announcementId))
    .where(eq(announcements.orgId, orgId))
    .limit(limit);
}

/** A draft copy of an announcement in another space, for the cross-space send. Returns the new id. */
export async function createDraftCopy(
  db: Db,
  data: {
    orgId: string;
    spaceId: string;
    createdBy: string;
    title: string;
    source: string;
    emailSubject: string | null;
  },
) {
  const [copy] = await db
    .insert(announcements)
    .values({ ...data, status: 'draft' })
    .returning({ id: announcements.id });
  return copy?.id;
}

/** A different announcement in the organisation with this title that was sent since `since`. */
export async function findRecentlySentWithTitle(db: Db, orgId: string, title: string, exceptId: string, since: Date) {
  const [row] = await db
    .select({ id: announcements.id, updatedAt: announcements.updatedAt })
    .from(announcements)
    .where(
      and(
        eq(announcements.orgId, orgId),
        eq(announcements.title, title),
        gte(announcements.updatedAt, since),
        ne(announcements.id, exceptId),
        eq(announcements.status, 'sent'),
      ),
    )
    .limit(1);
  return row;
}
