import { and, eq, inArray, sql } from 'drizzle-orm';
import { creditLedger } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type LedgerRow = typeof creditLedger.$inferInsert;

export async function appendLedgerRows(tx: Tx, rows: LedgerRow[]): Promise<void> {
  if (rows.length > 0) await tx.insert(creditLedger).values(rows);
}

export type SpendGroup = { bucket: 'allowance' | 'topup'; periodEnd: Date | null; outstanding: number };

/** Credits still out for a reference: what was spent under it minus what was already refunded, per bucket and allowance period. */
export async function outstandingSpendGroups(
  tx: Tx,
  scope: { orgId: string; walletId: string; reference: string },
): Promise<SpendGroup[]> {
  const rows = await tx
    .select({
      bucket: creditLedger.bucket,
      periodEnd: creditLedger.allowancePeriodEnd,
      net: sql<number>`coalesce(sum(${creditLedger.amount}), 0)::int`,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.orgId, scope.orgId),
        eq(creditLedger.walletId, scope.walletId),
        eq(creditLedger.reference, scope.reference),
        inArray(creditLedger.reason, ['spend', 'refund', 'hold', 'hold_release']),
      ),
    )
    .groupBy(creditLedger.bucket, creditLedger.allowancePeriodEnd);
  const groups: SpendGroup[] = [];
  for (const row of rows) {
    if ((row.bucket === 'allowance' || row.bucket === 'topup') && row.net < 0) {
      groups.push({ bucket: row.bucket, periodEnd: row.periodEnd, outstanding: -row.net });
    }
  }
  return groups;
}
