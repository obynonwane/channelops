import { and, eq, inArray, sql } from 'drizzle-orm';
import { creditLedger } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type LedgerRow = typeof creditLedger.$inferInsert;

export async function appendLedgerRows(tx: Tx, rows: LedgerRow[]): Promise<void> {
  if (rows.length > 0) await tx.insert(creditLedger).values(rows);
}

/** Credits still out for a reference: what was spent under it, minus what was already refunded, per bucket. */
export async function outstandingSpend(
  tx: Tx,
  scope: { orgId: string; walletId: string; reference: string },
): Promise<Record<'allowance' | 'topup', number>> {
  const rows = await tx
    .select({ bucket: creditLedger.bucket, net: sql<number>`coalesce(sum(${creditLedger.amount}), 0)::int` })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.orgId, scope.orgId),
        eq(creditLedger.walletId, scope.walletId),
        eq(creditLedger.reference, scope.reference),
        inArray(creditLedger.reason, ['spend', 'refund']),
      ),
    )
    .groupBy(creditLedger.bucket);
  const out = { allowance: 0, topup: 0 };
  for (const row of rows) {
    if (row.bucket === 'allowance' || row.bucket === 'topup') out[row.bucket] = Math.max(0, -row.net);
  }
  return out;
}
