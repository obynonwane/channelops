import { eq, and } from 'drizzle-orm';
import { lineCreditAccounts, lineCreditTransactions, lineMonthlyUsage, getSystemSetting, type Db } from '../db/index.js';

export const LINE_FREE_MONTHLY_QUOTA = 500;
export const LINE_CREDIT_RATE = 2;

export async function getLineFreeMonthlyQuota(): Promise<number> {
  return parseInt(await getSystemSetting('line_free_monthly_quota'), 10) || 500;
}

export async function getLineCreditRate(): Promise<number> {
  return parseInt(await getSystemSetting('line_credit_rate'), 10) || 2;
}

function currentYearMonth(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function getLineMonthlyUsage(db: Db, orgId: string): Promise<number> {
  const row = await db.query.lineMonthlyUsage.findFirst({
    where: and(
      eq(lineMonthlyUsage.orgId, orgId),
      eq(lineMonthlyUsage.yearMonth, currentYearMonth())
    ),
    columns: { messagesSent: true },
  });
  return row?.messagesSent ?? 0;
}

export async function checkLineCredits(
  db: Db,
  orgId: string,
  channelCount: number
): Promise<void> {
  if (channelCount === 0) return;

  const [freeQuota, creditRate] = await Promise.all([getLineFreeMonthlyQuota(), getLineCreditRate()]);
  const used = await getLineMonthlyUsage(db, orgId);
  const remaining = Math.max(0, freeQuota - used);
  const overage = Math.max(0, channelCount - remaining);

  if (overage === 0) return;

  const creditsNeeded = overage * creditRate;
  const acct = await db.query.lineCreditAccounts.findFirst({
    where: eq(lineCreditAccounts.orgId, orgId),
    columns: { balance: true },
  });
  const balance = acct?.balance ?? 0;

  if (balance < creditsNeeded) {
    throw new Error(
      `Insufficient LINE credits. Sending to ${channelCount} LINE contacts this month requires ${creditsNeeded} credits (${overage} messages over your ${freeQuota}/month free quota at ${creditRate} credits each), but your balance is ${balance}. Top up in Settings → LINE Credits.`
    );
  }
}

export async function deductLineCredits(
  db: Db,
  orgId: string,
  channelCount: number
): Promise<void> {
  if (channelCount === 0) return;

  const [freeQuota, creditRate] = await Promise.all([getLineFreeMonthlyQuota(), getLineCreditRate()]);
  const yearMonth = currentYearMonth();

  await db.transaction(async tx => {
    // Update monthly usage counter
    const existing = await tx.query.lineMonthlyUsage.findFirst({
      where: and(eq(lineMonthlyUsage.orgId, orgId), eq(lineMonthlyUsage.yearMonth, yearMonth)),
    });
    if (existing) {
      await tx.update(lineMonthlyUsage)
        .set({ messagesSent: existing.messagesSent + channelCount, updatedAt: new Date() })
        .where(and(eq(lineMonthlyUsage.orgId, orgId), eq(lineMonthlyUsage.yearMonth, yearMonth)));
    } else {
      await tx.insert(lineMonthlyUsage).values({ orgId, yearMonth, messagesSent: channelCount });
    }

    // Deduct credits for overage portion
    const newUsed = (existing?.messagesSent ?? 0) + channelCount;
    const prevUsed = existing?.messagesSent ?? 0;
    const prevRemaining = Math.max(0, freeQuota - prevUsed);
    const overage = Math.max(0, channelCount - prevRemaining);
    if (overage === 0) return;

    const creditsToDeduct = overage * creditRate;
    const [acct] = await tx.select().from(lineCreditAccounts).where(eq(lineCreditAccounts.orgId, orgId)).limit(1);
    if (!acct) return;

    const newBalance = acct.balance - creditsToDeduct;
    await tx.update(lineCreditAccounts)
      .set({ balance: newBalance, updatedAt: new Date() })
      .where(eq(lineCreditAccounts.orgId, orgId));

    await tx.insert(lineCreditTransactions).values({
      orgId,
      type: 'debit',
      amount: -creditsToDeduct,
      balanceAfter: newBalance,
      description: `LINE send — ${overage} messages over free quota`,
    });

    // suppress unused variable warning
    void newUsed;
  });
}
