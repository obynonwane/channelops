import { and, eq } from 'drizzle-orm';
import { announcementLangVariants } from '../db/index.js';
import type { Db } from '../db/index.js';

// Language variants have no organisation column: callers check the announcement's organisation first.

export async function listLangVariants(db: Db, announcementId: string) {
  return db.query.announcementLangVariants.findMany({
    where: eq(announcementLangVariants.announcementId, announcementId),
  });
}

/** A variant written by hand; replaces the source of an existing one in the same language. */
export async function upsertManualLangVariant(db: Db, announcementId: string, language: string, source: string) {
  const [variant] = await db
    .insert(announcementLangVariants)
    .values({ announcementId, language, source, status: 'draft', translatedBy: 'manual' })
    .onConflictDoUpdate({
      target: [announcementLangVariants.announcementId, announcementLangVariants.language],
      set: { source, updatedAt: new Date() },
    })
    .returning();
  return variant;
}

/** A machine translation; replaces the source of an existing variant in the same language. */
export async function upsertAiLangVariant(db: Db, announcementId: string, language: string, source: string) {
  const [variant] = await db
    .insert(announcementLangVariants)
    .values({ announcementId, language, source, status: 'draft', translatedBy: 'ai' })
    .onConflictDoUpdate({
      target: [announcementLangVariants.announcementId, announcementLangVariants.language],
      set: { source, translatedBy: 'ai', updatedAt: new Date() },
    })
    .returning();
  return variant;
}

export async function deleteLangVariant(db: Db, announcementId: string, language: string) {
  await db
    .delete(announcementLangVariants)
    .where(
      and(eq(announcementLangVariants.announcementId, announcementId), eq(announcementLangVariants.language, language)),
    );
}
