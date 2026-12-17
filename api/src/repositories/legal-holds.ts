import { and, desc, eq, sql } from 'drizzle-orm';
import { announcements, legalHoldItems, legalHolds, monitoredMessages, partners } from '../db/index.js';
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

const ITEM_TABLES = { announcement: announcements, conversation: monitoredMessages, partner: partners } as const;

export type LegalHoldItem = { itemType: keyof typeof ITEM_TABLES; itemId: string };

export async function legalHoldItemExists(db: Db, orgId: string, item: LegalHoldItem) {
  const table = ITEM_TABLES[item.itemType];
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, item.itemId), eq(table.orgId, orgId)))
    .limit(1);
  return row !== undefined;
}

/**
 * Adds the item (ignored if already there) and bumps the hold's record count only when it was new.
 * Returns false when the hold is not active (or not the organisation's) by the time the row is locked.
 */
export async function addLegalHoldItem(db: Db, orgId: string, holdId: string, item: LegalHoldItem) {
  return db.transaction(async (tx) => {
    const [hold] = await tx
      .select({ id: legalHolds.id })
      .from(legalHolds)
      .where(and(eq(legalHolds.id, holdId), eq(legalHolds.orgId, orgId), eq(legalHolds.active, true)))
      .for('update');
    if (!hold) return false;
    const inserted = await tx
      .insert(legalHoldItems)
      .values({ holdId, itemType: item.itemType, itemId: item.itemId })
      .onConflictDoNothing()
      .returning({ id: legalHoldItems.id });
    if (inserted.length > 0) {
      await tx
        .update(legalHolds)
        .set({ recordCount: sql`record_count + 1` })
        .where(eq(legalHolds.id, holdId));
    }
    return true;
  });
}

/** The caller has checked the hold's organisation; items have no organisation column of their own. */
export async function listLegalHoldItems(db: Db, holdId: string) {
  return db.select().from(legalHoldItems).where(eq(legalHoldItems.holdId, holdId));
}
