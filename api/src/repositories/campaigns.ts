import { and, asc, count, eq, sql } from 'drizzle-orm';
import { announcements, campaignAnnouncements, campaigns } from '../db/schema.js';
import type { Db } from '../db/index.js';
import type { PageCursor } from '../lib/paging.js';

export type CampaignChanges = {
  name?: string | undefined;
  description?: string | undefined;
  status?: 'draft' | 'active' | 'completed' | 'archived' | undefined;
};

/** One keyset page of campaigns, oldest first; the total is counted on the first page only. */
export async function listCampaignsPage(
  db: Db,
  orgId: string,
  spaceId: string | undefined,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const matching = spaceId
    ? and(eq(campaigns.orgId, orgId), eq(campaigns.spaceId, spaceId))
    : eq(campaigns.orgId, orgId);
  const after = page.after
    ? sql`(${campaigns.createdAt}, ${campaigns.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, totals] = await Promise.all([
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
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(campaigns)
          .where(matching),
  ]);
  return { rows, total: totals?.[0]?.n };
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
    .orderBy(asc(campaignAnnouncements.sendOrder));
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

/** Adds the announcement to the campaign, or changes its order if already there. The caller has checked both organisations. */
export async function addCampaignAnnouncement(db: Db, campaignId: string, announcementId: string, sendOrder: number) {
  const [item] = await db
    .insert(campaignAnnouncements)
    .values({ campaignId, announcementId, sendOrder })
    .onConflictDoUpdate({
      target: [campaignAnnouncements.campaignId, campaignAnnouncements.announcementId],
      set: { sendOrder },
    })
    .returning();
  return item;
}

/** The caller has checked the campaign's organisation. */
export async function removeCampaignAnnouncement(db: Db, campaignId: string, announcementId: string) {
  await db
    .delete(campaignAnnouncements)
    .where(
      and(eq(campaignAnnouncements.campaignId, campaignId), eq(campaignAnnouncements.announcementId, announcementId)),
    );
}
