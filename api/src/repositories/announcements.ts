import { eq, and, desc, gte, ilike, inArray, count, ne, sql } from 'drizzle-orm';
import { announcements, variants, deliveryLog, announcementAcks } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { MergeFieldSources } from '../db/schema.js';
import type { Tx } from './credit-wallets.js';
import type { AnnouncementStatus, Platform } from '../types/index.js';
import type { EmailDesignSnapshot } from '../services/email-design/schema.js';
import type { SpaceScope } from '../lib/space-access.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';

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
  emailDesign?: EmailDesignSnapshot;
  emailDesignId?: string;
  attachmentUrls?: string[];
  attachments?: (typeof announcements.$inferInsert)['attachments'];
  viaConnections?: Record<string, string> | undefined;
  mergeFields?: MergeFieldSources;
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

export type AnnouncementListFilter = {
  q?: string | undefined;
  status?: AnnouncementStatus | undefined;
  scope: SpaceScope;
};

function listConditions(orgId: string, filter: AnnouncementListFilter) {
  const conditions = [eq(announcements.orgId, orgId)];
  if (filter.scope) conditions.push(inArray(announcements.spaceId, filter.scope.spaceIds));
  if (filter.status) conditions.push(eq(announcements.status, filter.status));
  const q = filter.q?.trim();
  if (q) conditions.push(ilike(announcements.title, `%${escapeLike(q)}%`));
  return conditions;
}

const createdText = sql<string>`${announcements.createdAt}::text`;

/** One keyset page of announcements, newest first. Counts of deliveries and confirmations are read for these rows only. */
export async function listAnnouncementsPage(
  db: Db,
  orgId: string,
  filter: AnnouncementListFilter,
  page: { limit: number; after?: PageCursor | undefined },
) {
  if (filter.scope && filter.scope.spaceIds.length === 0) return { rows: [], total: page.after ? undefined : 0 };
  const conditions = listConditions(orgId, filter);
  const matching = and(...conditions);
  const after = page.after
    ? sql`(${announcements.createdAt}, ${announcements.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;

  const [rows, totals] = await Promise.all([
    db
      .select({ announcement: announcements, sortKey: createdText })
      .from(announcements)
      .where(and(matching, after))
      .orderBy(desc(announcements.createdAt), desc(announcements.id))
      .limit(page.limit + 1),
    page.after ? Promise.resolve(undefined) : db.select({ cnt: count() }).from(announcements).where(matching),
  ]);

  const shown = rows.slice(0, page.limit).map((r) => r.announcement);
  const counts = await countsFor(
    db,
    shown.map((r) => r.id),
  );
  const withCounts = rows.map((r, i) => ({
    ...r.announcement,
    sortKey: r.sortKey,
    deliveredCount: i < page.limit ? (counts.delivered.get(r.announcement.id) ?? 0) : 0,
    targetedCount: i < page.limit ? (counts.targeted.get(r.announcement.id) ?? 0) : 0,
    confirmedCount: i < page.limit ? (counts.confirmed.get(r.announcement.id) ?? 0) : 0,
  }));
  return { rows: withCounts, total: totals?.[0]?.cnt };
}

async function countsFor(db: Db, ids: string[]) {
  const delivered = new Map<string, number>();
  const targeted = new Map<string, number>();
  const confirmed = new Map<string, number>();
  if (ids.length === 0) return { delivered, targeted, confirmed };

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
  for (const r of deliveryRows) {
    const id = r.announcementId ?? '';
    targeted.set(id, (targeted.get(id) ?? 0) + r.cnt);
    if (r.status === 'sent') delivered.set(id, r.cnt);
  }
  for (const r of ackRows) confirmed.set(r.announcementId ?? '', r.cnt);
  return { delivered, targeted, confirmed };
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
    emailDesign?: EmailDesignSnapshot | null;
    emailDesignId?: string | null;
    attachmentUrls?: string[];
    attachments?: (typeof announcements.$inferInsert)['attachments'];
    requestAck?: boolean;
    ackDeadlineAt?: Date | null;
    viaConnections?: Record<string, string>;
    mergeFields?: MergeFieldSources;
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

/** A subquery of one announcement's id, only when it belongs to the organisation. */
export function announcementIdInOrg(db: Db | Tx, orgId: string, announcementId: string) {
  return db
    .select({ id: announcements.id })
    .from(announcements)
    .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)));
}

/** Moves a scheduled announcement to another status; false when it is no longer scheduled, so a send already under way is left alone. */
export async function leaveScheduled(
  db: Db | Tx,
  id: string,
  orgId: string,
  status: 'cancelled' | 'draft',
): Promise<boolean> {
  const rows = await db
    .update(announcements)
    .set({ status, updatedAt: new Date(), ...(status === 'draft' && { approvedBy: null }) })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId), eq(announcements.status, 'scheduled')))
    .returning({ id: announcements.id });
  return rows.length > 0;
}
