import { and, eq } from 'drizzle-orm';
import { smsCreditAccounts, smsCreditTransactions, type createDb } from '../db/index.js';

type Db = ReturnType<typeof createDb>;

/** The old per-organisation SMS balance, used only while staff have not switched credits on. */
export async function requireLegacySmsBalance(db: Db, orgId: string): Promise<{ balance: number }> {
  const account = await db.query.smsCreditAccounts.findFirst({ where: eq(smsCreditAccounts.orgId, orgId) });
  if (!account || account.balance < 1) throw new Error('Insufficient SMS credits. Top up in Settings → SMS.');
  return account;
}

export async function deductLegacySmsCredit(
  db: Db,
  send: { orgId: string; announcementId: string; to: string; balance: number },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(smsCreditAccounts)
      .set({ balance: send.balance - 1, updatedAt: new Date() })
      .where(and(eq(smsCreditAccounts.orgId, send.orgId), eq(smsCreditAccounts.balance, send.balance)));
    await tx.insert(smsCreditTransactions).values({
      orgId: send.orgId,
      type: 'send',
      amount: -1,
      balanceAfter: send.balance - 1,
      description: `SMS sent to ${send.to}`,
      referenceId: send.announcementId,
    });
  });
}
