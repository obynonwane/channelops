import { and, eq } from 'drizzle-orm';
import { announcementAudiences, announcementChannels, announcements } from '../db/index.js';
import type { Db } from '../db/index.js';

export type RecipientMode = 'all' | 'audiences' | 'channels';

export async function getSelection(db: Db, orgId: string, announcementId: string) {
  const owned = and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId));
  const audienceRows = await db
    .select({ id: announcementAudiences.audienceId })
    .from(announcementAudiences)
    .innerJoin(announcements, eq(announcements.id, announcementAudiences.announcementId))
    .where(owned);
  const channelRows = await db
    .select({ id: announcementChannels.channelId })
    .from(announcementChannels)
    .innerJoin(announcements, eq(announcements.id, announcementChannels.announcementId))
    .where(owned);
  return { audienceIds: audienceRows.map((r) => r.id), channelIds: channelRows.map((r) => r.id) };
}

/** Replaces the chosen audiences and channels of a draft. The caller has already loaded the announcement for this org. */
export async function replaceSelection(
  db: Db,
  announcementId: string,
  orgId: string,
  next: { mode: RecipientMode; audienceIds: string[]; channelIds: string[] },
) {
  await db.transaction(async (tx) => {
    await tx
      .update(announcements)
      .set({ audienceMode: next.mode })
      .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)));
    await tx.delete(announcementAudiences).where(eq(announcementAudiences.announcementId, announcementId));
    await tx.delete(announcementChannels).where(eq(announcementChannels.announcementId, announcementId));
    if (next.mode === 'audiences' && next.audienceIds.length > 0) {
      await tx
        .insert(announcementAudiences)
        .values(next.audienceIds.map((audienceId) => ({ announcementId, audienceId })));
    }
    if (next.mode === 'channels' && next.channelIds.length > 0) {
      await tx.insert(announcementChannels).values(next.channelIds.map((channelId) => ({ announcementId, channelId })));
    }
  });
}
