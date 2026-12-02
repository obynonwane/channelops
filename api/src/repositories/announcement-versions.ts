import { and, desc, eq, inArray, max } from 'drizzle-orm';
import { announcementVersions, announcements } from '../db/index.js';
import type { Db } from '../db/index.js';

type SaveType = 'manual' | 'auto' | 'ai' | 'submit';

function inOrg(db: Db, orgId: string, announcementId: string) {
  return inArray(
    announcementVersions.announcementId,
    db
      .select({ id: announcements.id })
      .from(announcements)
      .where(and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId))),
  );
}

export async function listVersions(db: Db, orgId: string, announcementId: string) {
  return db.query.announcementVersions.findMany({
    where: inOrg(db, orgId, announcementId),
    orderBy: [desc(announcementVersions.version)],
  });
}

export async function getVersion(db: Db, orgId: string, announcementId: string, version: number) {
  return db.query.announcementVersions.findFirst({
    where: and(inOrg(db, orgId, announcementId), eq(announcementVersions.version, version)),
  });
}

/** Appends the next version number. The caller has already confirmed the announcement belongs to `orgId`. */
export async function saveVersion(
  db: Db,
  orgId: string,
  data: { announcementId: string; source: string; savedBy: string; saveType: SaveType },
) {
  const [latest] = await db
    .select({ maxVer: max(announcementVersions.version) })
    .from(announcementVersions)
    .where(inOrg(db, orgId, data.announcementId));
  const [row] = await db
    .insert(announcementVersions)
    .values({ ...data, version: (latest?.maxVer ?? 0) + 1 })
    .returning();
  if (!row) throw new Error('insert returned no rows');
  return row;
}
