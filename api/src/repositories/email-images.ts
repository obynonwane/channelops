import { and, desc, eq, inArray, isNotNull, like, sql } from 'drizzle-orm';
import { announcements, emailDesigns, emailImages, emailSignatures } from '../db/index.js';
import type { Db } from '../db/index.js';
import { escapeLike, firstPageTotal, type PageCursor } from '../lib/paging.js';
import { spaceInScope } from './space-channels.js';
import type { SpaceScope } from '../lib/space-access.js';

const WAITING_STATUSES = ['draft', 'pending_approval', 'scheduled', 'sending', 'failed'];

/** One keyset page of the library pictures of the Spaces in scope, newest first. */
export async function listEmailImagesPage(
  db: Db,
  orgId: string,
  scope: SpaceScope,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const matching = and(eq(emailImages.orgId, orgId), spaceInScope(emailImages.spaceId, scope));
  const after = page.after
    ? sql`(${emailImages.createdAt}, ${emailImages.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ image: emailImages, sortKey: sql<string>`${emailImages.createdAt}::text` })
      .from(emailImages)
      .where(and(matching, after))
      .orderBy(desc(emailImages.createdAt), desc(emailImages.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(emailImages)
        .where(matching),
    ),
  ]);
  return { rows: rows.map(({ image, sortKey }) => ({ ...image, sortKey })), total };
}

export async function getEmailImage(db: Db, orgId: string, id: string) {
  return db.query.emailImages.findFirst({ where: and(eq(emailImages.id, id), eq(emailImages.orgId, orgId)) });
}

export async function createEmailImage(
  db: Db,
  orgId: string,
  data: { spaceId: string; createdBy: string; name: string; url: string; sizeBytes: number },
) {
  const [image] = await db
    .insert(emailImages)
    .values({ orgId, ...data })
    .returning();
  return image;
}

export async function deleteEmailImage(db: Db, orgId: string, id: string) {
  await db.delete(emailImages).where(and(eq(emailImages.id, id), eq(emailImages.orgId, orgId)));
}

/** True while a saved design or an email that has not gone out yet shows the picture. */
export async function isImageInUse(db: Db, orgId: string, url: string): Promise<boolean> {
  const needle = `%${escapeLike(url)}%`;
  const [design, email] = await Promise.all([
    db
      .select({ id: emailDesigns.id })
      .from(emailDesigns)
      .where(and(eq(emailDesigns.orgId, orgId), like(sql`${emailDesigns.content}::text`, needle)))
      .limit(1),
    db
      .select({ id: announcements.id })
      .from(announcements)
      .where(
        and(
          eq(announcements.orgId, orgId),
          inArray(announcements.status, WAITING_STATUSES),
          isNotNull(announcements.emailDesign),
          like(sql`${announcements.emailDesign}::text`, needle),
        ),
      )
      .limit(1),
  ]);
  return design.length > 0 || email.length > 0;
}

export async function getEmailSignature(db: Db, orgId: string, userId: string) {
  return db.query.emailSignatures.findFirst({
    where: and(eq(emailSignatures.orgId, orgId), eq(emailSignatures.userId, userId)),
  });
}

export async function saveEmailSignature(db: Db, orgId: string, userId: string, text: string) {
  const [saved] = await db
    .insert(emailSignatures)
    .values({ orgId, userId, text })
    .onConflictDoUpdate({
      target: [emailSignatures.userId, emailSignatures.orgId],
      set: { text, updatedAt: new Date() },
    })
    .returning();
  return saved;
}

export async function deleteEmailSignature(db: Db, orgId: string, userId: string) {
  await db.delete(emailSignatures).where(and(eq(emailSignatures.orgId, orgId), eq(emailSignatures.userId, userId)));
}
