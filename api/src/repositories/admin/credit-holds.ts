import { and, eq, lt, ne } from 'drizzle-orm';
import { announcements, creditHolds } from '../../db/index.js';
import type { Db } from '../../db/index.js';

/** Held credits, across organisations, whose announcement is no longer waiting to be sent, made before the given time. */
export async function listOrphanedHolds(db: Db, createdBefore: Date) {
  return db
    .select({ announcementId: creditHolds.announcementId, orgId: creditHolds.orgId })
    .from(creditHolds)
    .innerJoin(announcements, eq(announcements.id, creditHolds.announcementId))
    .where(
      and(
        eq(creditHolds.status, 'held'),
        ne(announcements.status, 'scheduled'),
        lt(creditHolds.createdAt, createdBefore),
      ),
    )
    .groupBy(creditHolds.announcementId, creditHolds.orgId);
}
