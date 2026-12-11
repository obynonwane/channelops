import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { creditLedger, creditPacks, creditWallets, packPurchases, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type PackPurchase = typeof packPurchases.$inferSelect;

export async function findActivePack(db: Db, packId: string) {
  const [row] = await db
    .select()
    .from(creditPacks)
    .where(and(eq(creditPacks.id, packId), eq(creditPacks.active, true)))
    .limit(1);
  return row;
}

export async function insertPackPurchase(db: Db | Tx, values: typeof packPurchases.$inferInsert): Promise<void> {
  await db.insert(packPurchases).values(values);
}

export async function findPackPurchase(db: Db | Tx, invoiceId: string): Promise<PackPurchase | undefined> {
  const [row] = await db.select().from(packPurchases).where(eq(packPurchases.invoiceId, invoiceId)).limit(1);
  return row;
}

export async function listActiveMembers(db: Db, orgId: string) {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.orgId, orgId), isNull(users.deactivatedAt)))
    .orderBy(users.name);
}

export async function listOrgWallets(db: Db, orgId: string) {
  return db
    .select({
      userId: creditWallets.userId,
      creditType: creditWallets.creditType,
      allowance: creditWallets.allowanceBalance,
      topup: creditWallets.topupBalance,
    })
    .from(creditWallets)
    .where(eq(creditWallets.orgId, orgId));
}

/** Credits spent since a date, net of refunds, for each person's wallet. */
export async function listSpendSince(db: Db, orgId: string, since: Date) {
  return db
    .select({
      userId: creditWallets.userId,
      creditType: creditLedger.creditType,
      spent: sql<number>`COALESCE(-SUM(${creditLedger.amount}), 0)::int`,
    })
    .from(creditLedger)
    .innerJoin(creditWallets, eq(creditWallets.id, creditLedger.walletId))
    .where(
      and(
        eq(creditLedger.orgId, orgId),
        inArray(creditLedger.reason, ['spend', 'refund']),
        gte(creditLedger.createdAt, since),
      ),
    )
    .groupBy(creditWallets.userId, creditLedger.creditType);
}
