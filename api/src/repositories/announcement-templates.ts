import { and, eq, or } from 'drizzle-orm';
import { announcementTemplates } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewAnnouncementTemplate = Omit<typeof announcementTemplates.$inferInsert, 'orgId' | 'createdBy'>;
export type AnnouncementTemplateChanges = Partial<typeof announcementTemplates.$inferSelect>;

const visibleTo = (userId: string) =>
  or(eq(announcementTemplates.visibility, 'org'), eq(announcementTemplates.createdBy, userId));

/** Templates shared with the organisation, plus the user's own personal ones. */
export async function listVisibleAnnouncementTemplates(db: Db, orgId: string, userId: string) {
  return db.query.announcementTemplates.findMany({
    where: and(eq(announcementTemplates.orgId, orgId), visibleTo(userId)),
  });
}

export async function getVisibleAnnouncementTemplate(db: Db, orgId: string, userId: string, id: string) {
  return db.query.announcementTemplates.findFirst({
    where: and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId), visibleTo(userId)),
  });
}

export async function getAnnouncementTemplate(db: Db, orgId: string, id: string) {
  return db.query.announcementTemplates.findFirst({
    where: and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId)),
  });
}

export async function createAnnouncementTemplate(
  db: Db,
  orgId: string,
  createdBy: string,
  data: NewAnnouncementTemplate,
) {
  const [template] = await db
    .insert(announcementTemplates)
    .values({ orgId, createdBy, ...data })
    .returning();
  return template;
}

export async function updateAnnouncementTemplate(
  db: Db,
  orgId: string,
  id: string,
  changes: AnnouncementTemplateChanges,
) {
  const [updated] = await db
    .update(announcementTemplates)
    .set(changes)
    .where(and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteAnnouncementTemplate(db: Db, orgId: string, id: string) {
  await db
    .delete(announcementTemplates)
    .where(and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId)));
}
