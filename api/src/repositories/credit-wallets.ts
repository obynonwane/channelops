import { and, eq, isNull } from 'drizzle-orm';
import { creditWallets } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { CreditType } from '../lib/credit-types.js';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type CreditWallet = typeof creditWallets.$inferSelect;

export type WalletKey = { orgId: string; userId: string | null; type: CreditType };

function matches({ orgId, userId, type }: WalletKey) {
  return and(
    eq(creditWallets.orgId, orgId),
    userId === null ? isNull(creditWallets.userId) : eq(creditWallets.userId, userId),
    eq(creditWallets.creditType, type),
  );
}

export async function findWallet(db: Db | Tx, key: WalletKey): Promise<CreditWallet | undefined> {
  const [wallet] = await db.select().from(creditWallets).where(matches(key)).limit(1);
  return wallet;
}

/** Finds the wallet and holds its row until the transaction ends, so no other change can read the old balance. */
export async function lockWallet(tx: Tx, key: WalletKey): Promise<CreditWallet | undefined> {
  const [wallet] = await tx.select().from(creditWallets).where(matches(key)).for('update').limit(1);
  return wallet;
}

/** Creates the wallet when it is missing, then locks it. */
export async function lockOrCreateWallet(tx: Tx, key: WalletKey): Promise<CreditWallet> {
  await tx
    .insert(creditWallets)
    .values({ orgId: key.orgId, userId: key.userId, creditType: key.type })
    .onConflictDoNothing();
  const wallet = await lockWallet(tx, key);
  if (!wallet) throw new Error('Credit wallet could not be created');
  return wallet;
}

export async function setWalletBalances(
  tx: Tx,
  wallet: { orgId: string; walletId: string },
  balances: { allowance: number; topup: number },
): Promise<void> {
  await tx
    .update(creditWallets)
    .set({ allowanceBalance: balances.allowance, topupBalance: balances.topup, updatedAt: new Date() })
    .where(and(eq(creditWallets.id, wallet.walletId), eq(creditWallets.orgId, wallet.orgId)));
}

export async function listWalletsForOwner(db: Db | Tx, orgId: string, userId: string | null): Promise<CreditWallet[]> {
  return db
    .select()
    .from(creditWallets)
    .where(
      and(
        eq(creditWallets.orgId, orgId),
        userId === null ? isNull(creditWallets.userId) : eq(creditWallets.userId, userId),
      ),
    );
}

export async function setAllowancePeriod(
  tx: Tx,
  wallet: { orgId: string; walletId: string },
  period: { start: Date | null; end: Date | null },
): Promise<void> {
  await tx
    .update(creditWallets)
    .set({ allowancePeriodStart: period.start, allowancePeriodEnd: period.end, updatedAt: new Date() })
    .where(and(eq(creditWallets.id, wallet.walletId), eq(creditWallets.orgId, wallet.orgId)));
}
