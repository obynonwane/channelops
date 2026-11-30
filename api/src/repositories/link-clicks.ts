import { eq, sql } from 'drizzle-orm';
import { linkClicks } from '../db/index.js';
import type { Db } from '../db/index.js';

/**
 * Public short links have no organisation context: the short code is globally unique and is the only key,
 * so these two functions take it instead of an `orgId` (ADR 0017, public lookups).
 */
export async function findLinkByShortCode(db: Db, shortCode: string) {
  return db.query.linkClicks.findFirst({ where: eq(linkClicks.shortCode, shortCode) });
}

export async function recordLinkClick(db: Db, shortCode: string, firstClickedAt: Date | null) {
  const now = new Date();
  await db
    .update(linkClicks)
    .set({
      clickCount: sql`${linkClicks.clickCount} + 1`,
      lastClickedAt: now,
      ...(firstClickedAt == null && { firstClickedAt: now }),
    })
    .where(eq(linkClicks.shortCode, shortCode));
}
