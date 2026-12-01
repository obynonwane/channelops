import { and, desc, eq } from 'drizzle-orm';
import { messageArchive } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listArchiveEntries(db: Db, orgId: string, limit: number, offset: number) {
  return db
    .select()
    .from(messageArchive)
    .where(eq(messageArchive.orgId, orgId))
    .orderBy(desc(messageArchive.archivedAt))
    .limit(limit)
    .offset(offset);
}

export async function getArchiveEntry(db: Db, orgId: string, announcementId: string) {
  const rows = await db
    .select()
    .from(messageArchive)
    .where(and(eq(messageArchive.orgId, orgId), eq(messageArchive.announcementId, announcementId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createArchiveEntry(db: Db, data: typeof messageArchive.$inferInsert) {
  await db.insert(messageArchive).values(data);
}
