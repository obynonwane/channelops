import { desc, eq } from 'drizzle-orm';
import {
  lineCreditAccounts,
  lineCreditTransactions,
  smsCreditAccounts,
  smsCreditTransactions,
  viberCreditAccounts,
  viberCreditTransactions,
  waCreditAccounts,
  waCreditTransactions,
} from '../db/index.js';
import type { Db } from '../db/index.js';

/** Prepaid credit balances: one account row per organisation and a ledger of transactions, per messaging platform. */
export type CreditKind = 'line' | 'viber' | 'whatsapp' | 'sms';

function tables(kind: CreditKind) {
  switch (kind) {
    case 'line':
      return { accounts: lineCreditAccounts, transactions: lineCreditTransactions };
    case 'viber':
      return { accounts: viberCreditAccounts, transactions: viberCreditTransactions };
    case 'whatsapp':
      return { accounts: waCreditAccounts, transactions: waCreditTransactions };
    case 'sms':
      return { accounts: smsCreditAccounts, transactions: smsCreditTransactions };
  }
}

export async function getCreditAccount(db: Db, kind: CreditKind, orgId: string) {
  const { accounts } = tables(kind);
  const [account] = await db.select().from(accounts).where(eq(accounts.orgId, orgId)).limit(1);
  return account;
}

export async function getCreditBalance(db: Db, kind: CreditKind, orgId: string): Promise<number> {
  const { accounts } = tables(kind);
  const [account] = await db
    .select({ balance: accounts.balance })
    .from(accounts)
    .where(eq(accounts.orgId, orgId))
    .limit(1);
  return account?.balance ?? 0;
}

export async function listCreditTransactions(db: Db, kind: CreditKind, orgId: string, limit = 20) {
  const { transactions } = tables(kind);
  return db
    .select()
    .from(transactions)
    .where(eq(transactions.orgId, orgId))
    .orderBy(desc(transactions.createdAt))
    .limit(limit);
}

/** Adds `added` credits to the organisation's balance (creating the account on first purchase) and records the purchase. */
export async function addPurchasedCredits(
  db: Db,
  kind: CreditKind,
  orgId: string,
  added: number,
  description: string,
): Promise<number> {
  const { accounts, transactions } = tables(kind);
  let newBalance = added;
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(accounts).where(eq(accounts.orgId, orgId)).limit(1);
    if (existing) {
      newBalance = existing.balance + added;
      await tx.update(accounts).set({ balance: newBalance, updatedAt: new Date() }).where(eq(accounts.orgId, orgId));
    } else {
      await tx.insert(accounts).values({ orgId, balance: added });
      newBalance = added;
    }
    await tx.insert(transactions).values({
      orgId,
      type: 'purchase',
      amount: added,
      balanceAfter: newBalance,
      description,
    });
  });
  return newBalance;
}
