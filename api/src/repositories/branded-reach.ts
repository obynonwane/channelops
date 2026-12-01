import { eq } from 'drizzle-orm';
import { brandedReachSubscriptions } from '../db/index.js';
import type { Db } from '../db/index.js';

export type BrandedReachChanges = Partial<typeof brandedReachSubscriptions.$inferInsert>;

export async function getBrandedReach(db: Db, orgId: string) {
  return db.query.brandedReachSubscriptions.findFirst({ where: eq(brandedReachSubscriptions.orgId, orgId) });
}

/** Creates the subscription on first activation, otherwise switches the existing one back on. */
export async function activateBrandedReach(db: Db, orgId: string) {
  const existing = await getBrandedReach(db, orgId);
  if (existing) {
    await db
      .update(brandedReachSubscriptions)
      .set({ isActive: true, activatedAt: new Date() })
      .where(eq(brandedReachSubscriptions.orgId, orgId));
  } else {
    await db.insert(brandedReachSubscriptions).values({ orgId, isActive: true, activatedAt: new Date() });
  }
}

export async function deactivateBrandedReach(db: Db, orgId: string) {
  await db.update(brandedReachSubscriptions).set({ isActive: false }).where(eq(brandedReachSubscriptions.orgId, orgId));
}

export async function updateBrandedReach(db: Db, orgId: string, changes: BrandedReachChanges) {
  await db.update(brandedReachSubscriptions).set(changes).where(eq(brandedReachSubscriptions.orgId, orgId));
}
