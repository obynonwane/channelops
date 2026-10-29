import { eq, and, desc } from 'drizzle-orm';
import { announcements, variants } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { AnnouncementStatus, Platform } from '../types/index.js';

export type NewAnnouncement = {
  orgId: string;
  spaceId: string;
  title: string;
  source: string;
  createdBy: string;
  sendAt?: Date;
  emailSubject?: string;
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
    with: { variants: true } as never,
  });
}

export async function listAnnouncements(
  db: Db,
  orgId: string,
  spaceId?: string
) {
  return db.query.announcements.findMany({
    where: spaceId
      ? and(
          eq(announcements.orgId, orgId),
          eq(announcements.spaceId, spaceId)
        )
      : eq(announcements.orgId, orgId),
    orderBy: [desc(announcements.createdAt)],
  });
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
    requestAck?: boolean;
    ackDeadlineAt?: Date | null;
    updatedAt?: Date;
  }
) {
  const [row] = await db
    .update(announcements)
    .set({ ...fields, updatedAt: new Date() })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId)))
    .returning();
  if (!row) throw new Error('announcement not found');
  return row;
}

export async function updateAnnouncementStatus(
  db: Db,
  id: string,
  orgId: string,
  status: AnnouncementStatus,
  extra?: { approvedBy?: string; sendAt?: Date | null }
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
  payload: Record<string, unknown>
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

export async function getVariants(db: Db, announcementId: string) {
  return db.query.variants.findMany({
    where: eq(variants.announcementId, announcementId),
  });
}

export async function getVariantForPlatform(
  db: Db,
  announcementId: string,
  platform: Platform
) {
  return db.query.variants.findFirst({
    where: and(
      eq(variants.announcementId, announcementId),
      eq(variants.platform, platform)
    ),
  });
}
