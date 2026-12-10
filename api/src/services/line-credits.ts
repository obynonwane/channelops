import { eq, and } from 'drizzle-orm';
import {
  lineCreditAccounts,
  lineCreditTransactions,
  lineMonthlyUsage,
  getSystemSetting,
  type Db,
} from '../db/index.js';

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
    where: and(eq(lineMonthlyUsage.orgId, orgId), eq(lineMonthlyUsage.yearMonth, currentYearMonth())),
    columns: { messagesSent: true },
  });
  return row?.messagesSent ?? 0;
}
