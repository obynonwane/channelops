import { and, asc, count, desc, eq, inArray, ne, notExists, sql } from 'drizzle-orm';
import { announcements, campaignAnnouncements, campaigns } from '../db/schema.js';
import type { Db } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';
import type { SpaceScope } from '../lib/space-access.js';
import { spaceInScope } from './space-channels.js';

export type CampaignChanges = {
  name?: string | undefined;
  description?: string | undefined;
  status?: 'draft' | 'active' | 'completed' | 'archived' | undefined;
};

/** One keyset page of campaigns in the scope's Spaces, oldest first; the total is counted on the first page only. */
export async function listCampaignsPage(
  db: Db,
  orgId: string,
  scope: SpaceScope,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const matching = and(eq(campaigns.orgId, orgId), spaceInScope(campaigns.spaceId, scope));
  const after = page.after
    ? sql`(${campaigns.createdAt}, ${campaigns.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({
        id: campaigns.id,
        name: campaigns.name,
        description: campaigns.description,
        status: campaigns.status,
        spaceId: campaigns.spaceId,
        createdAt: campaigns.createdAt,
        announcementCount: count(campaignAnnouncements.id),
        sortKey: sql<string>`${campaigns.createdAt}::text`,
      })
      .from(campaigns)
      .leftJoin(campaignAnnouncements, eq(campaignAnnouncements.campaignId, campaigns.id))
      .where(and(matching, after))
      .groupBy(campaigns.id)
      .orderBy(asc(campaigns.createdAt), asc(campaigns.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(campaigns)
        .where(matching),
    ),
  ]);
  return { rows, total };
}

export async function createCampaign(
  db: Db,
  data: { orgId: string; spaceId: string; name: string; description?: string; createdBy: string },
) {
  const [campaign] = await db.insert(campaigns).values(data).returning();
  return campaign;
}

export async function getCampaign(db: Db, orgId: string, id: string) {
  return db.query.campaigns.findFirst({ where: and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)) });
}

/** The caller has checked the campaign's organisation. */
export async function listCampaignAnnouncements(db: Db, orgId: string, campaignId: string) {
  return db
    .select({
      id: campaignAnnouncements.id,
      announcementId: campaignAnnouncements.announcementId,
      sendOrder: campaignAnnouncements.sendOrder,
      title: announcements.title,
      status: announcements.status,
      createdAt: announcements.createdAt,
    })
    .from(campaignAnnouncements)
    .innerJoin(announcements, eq(campaignAnnouncements.announcementId, announcements.id))
    .where(and(eq(announcements.orgId, orgId), eq(campaignAnnouncements.campaignId, campaignId)))
    .orderBy(asc(campaignAnnouncements.sendOrder), asc(campaignAnnouncements.id));
}

export async function updateCampaign(db: Db, orgId: string, id: string, changes: CampaignChanges) {
  const [updated] = await db
    .update(campaigns)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteCampaign(db: Db, orgId: string, id: string) {
  await db.delete(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)));
}

/**
 * Puts the announcement in the campaign, or changes its order if it is already there. An announcement is in one campaign, so an
 * earlier link is removed in the same transaction. The caller has checked both organisations.
 */
export async function moveCampaignAnnouncement(
  db: Db,
  orgId: string,
  campaignId: string,
  announcementId: string,
  sendOrder: number | undefined,
) {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: announcements.id })
      .from(announcements)
      .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)))
      .for('update');
    await tx
      .delete(campaignAnnouncements)
      .where(
        and(eq(campaignAnnouncements.announcementId, announcementId), ne(campaignAnnouncements.campaignId, campaignId)),
      );
    const [last] = await tx
      .select({ n: sql<number>`coalesce(max(${campaignAnnouncements.sendOrder}), -1)::int` })
      .from(campaignAnnouncements)
      .where(eq(campaignAnnouncements.campaignId, campaignId));
    const order = sendOrder ?? (last?.n ?? -1) + 1;
    const [item] = await tx
      .insert(campaignAnnouncements)
      .values({ campaignId, announcementId, sendOrder: order })
      .onConflictDoUpdate({
        target: [campaignAnnouncements.campaignId, campaignAnnouncements.announcementId],
        set: sendOrder === undefined ? { campaignId } : { sendOrder },
      })
      .returning();
    return item;
  });
}

/** Takes the announcement out of whichever campaign it is in. */
export async function clearCampaignAnnouncement(db: Db, announcementId: string) {
  await db.delete(campaignAnnouncements).where(eq(campaignAnnouncements.announcementId, announcementId));
}

/** The campaign an announcement is in, if any. */
export async function getAnnouncementCampaign(db: Db, orgId: string, announcementId: string) {
  const [row] = await db
    .select({ id: campaigns.id, name: campaigns.name })
    .from(campaignAnnouncements)
    .innerJoin(campaigns, eq(campaigns.id, campaignAnnouncements.campaignId))
    .where(and(eq(campaignAnnouncements.announcementId, announcementId), eq(campaigns.orgId, orgId)))
    .limit(1);
  return row ?? null;
}

/** How many of a campaign's announcements are drafts, scheduled and sent. The caller has checked the campaign's organisation. */
export async function campaignTotals(db: Db, orgId: string, campaignId: string) {
  const rows = await db
    .select({ status: announcements.status, n: count() })
    .from(campaignAnnouncements)
    .innerJoin(announcements, eq(announcements.id, campaignAnnouncements.announcementId))
    .where(
      and(
        eq(campaignAnnouncements.campaignId, campaignId),
        eq(announcements.orgId, orgId),
        inArray(announcements.status, ['draft', 'scheduled', 'sent']),
      ),
    )
    .groupBy(announcements.status);
  const of = (status: string) => rows.find((row) => row.status === status)?.n ?? 0;
  return { draft: of('draft'), scheduled: of('scheduled'), sent: of('sent') };
}

/** One keyset page of drafts and sent announcements in a Space that are in no campaign yet, newest first. */
export async function listAnnouncementsWithoutCampaign(
  db: Db,
  orgId: string,
  spaceId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const after = page.after
    ? sql`(${announcements.createdAt}, ${announcements.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const rows = await db
    .select({
      id: announcements.id,
      title: announcements.title,
      status: announcements.status,
      createdAt: announcements.createdAt,
      sortKey: sql<string>`${announcements.createdAt}::text`,
    })
    .from(announcements)
    .where(
      and(
        eq(announcements.orgId, orgId),
        eq(announcements.spaceId, spaceId),
        inArray(announcements.status, ['draft', 'sent']),
        notExists(
          db
            .select({ one: sql`1` })
            .from(campaignAnnouncements)
            .where(eq(campaignAnnouncements.announcementId, announcements.id)),
        ),
        after,
      ),
    )
    .orderBy(desc(announcements.createdAt), desc(announcements.id))
    .limit(page.limit + 1);
  return { rows, total: undefined };
}

/** The caller has checked the campaign's organisation. */
export async function removeCampaignAnnouncement(db: Db, campaignId: string, announcementId: string) {
  await db
    .delete(campaignAnnouncements)
    .where(
      and(eq(campaignAnnouncements.campaignId, campaignId), eq(campaignAnnouncements.announcementId, announcementId)),
    );
}
