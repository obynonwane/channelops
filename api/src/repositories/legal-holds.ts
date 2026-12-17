import { and, desc, eq, sql } from 'drizzle-orm';
import { legalHoldItems, legalHolds } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listLegalHolds(db: Db, orgId: string) {
  return db.select().from(legalHolds).where(eq(legalHolds.orgId, orgId)).orderBy(desc(legalHolds.createdAt));
}

export async function createLegalHold(
  db: Db,
  data: {
    orgId: string;
    createdBy: string;
    name: string;
    description: string | undefined;
    holdFrom: Date | undefined;
    holdTo: Date | undefined;
  },
) {
  const [hold] = await db.insert(legalHolds).values(data).returning();
  return hold;
}

export async function getLegalHold(db: Db, orgId: string, id: string) {
  return db.query.legalHolds.findFirst({ where: and(eq(legalHolds.id, id), eq(legalHolds.orgId, orgId)) });
}

export async function getActiveLegalHold(db: Db, orgId: string, id: string) {
  return db.query.legalHolds.findFirst({
    where: and(eq(legalHolds.id, id), eq(legalHolds.orgId, orgId), eq(legalHolds.active, true)),
  });
}

export async function releaseLegalHold(db: Db, orgId: string, id: string, releasedBy: string) {
  await db
    .update(legalHolds)
    .set({ active: false, releasedAt: new Date(), releasedBy })
    .where(and(eq(legalHolds.id, id), eq(legalHolds.orgId, orgId)));
}

/** Adds the item (ignored if already there) and bumps the hold's record count only when it was new. The caller has checked the hold's organisation. */
export async function addLegalHoldItem(
  db: Db,
  orgId: string,
  holdId: string,
  item: { itemType: 'announcement' | 'conversation' | 'partner'; itemId: string },
) {
  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(legalHoldItems)
      .values({ holdId, itemType: item.itemType, itemId: item.itemId })
      .onConflictDoNothing()
      .returning({ id: legalHoldItems.id });
    if (inserted.length === 0) return;
    await tx
      .update(legalHolds)
      .set({ recordCount: sql`record_count + 1` })
      .where(and(eq(legalHolds.id, holdId), eq(legalHolds.orgId, orgId)));
  });
}

/** The caller has checked the hold's organisation; items have no organisation column of their own. */
export async function listLegalHoldItems(db: Db, holdId: string) {
  return db.select().from(legalHoldItems).where(eq(legalHoldItems.holdId, holdId));
}
