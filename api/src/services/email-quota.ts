import { eq, sql } from 'drizzle-orm';
import { orgs, planConfigs, type Db } from '../db/index.js';

// Overage rate charged to the customer above their monthly cap.
// At ~$1.50/1,000 Resend cost, $2.50/1,000 gives 67% gross margin on overage.
export const EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS = 250;

export async function getEmailUsage(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ emailMsgsThisMonth: orgs.emailMsgsThisMonth })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);
  return row?.emailMsgsThisMonth ?? 0;
}

export async function getEmailCap(db: Db, orgId: string): Promise<number> {
  const [org] = await db
    .select({ plan: orgs.plan, planOverrideEmailMonthlyCap: orgs.planOverrideEmailMonthlyCap })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);

  if (!org) return 10000;
  if (org.planOverrideEmailMonthlyCap !== null) return org.planOverrideEmailMonthlyCap;

  const [config] = await db
    .select({ emailMonthlyCap: planConfigs.emailMonthlyCap })
    .from(planConfigs)
    .where(eq(planConfigs.plan, org.plan))
    .limit(1);

  return config?.emailMonthlyCap ?? 10000;
}

export async function checkEmailQuota(
  db: Db,
  orgId: string,
  recipientCount: number,
): Promise<void> {
  if (recipientCount === 0) return;

  const used = await getEmailUsage(db, orgId);
  const cap = await getEmailCap(db, orgId);
  const remaining = Math.max(0, cap - used);

  if (recipientCount > remaining) {
    const overageCount = recipientCount - remaining;
    const overageCost = Math.ceil(overageCount / 1000) * (EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS / 100);
    throw new Error(
      `Email quota exceeded. You have ${remaining.toLocaleString()} of ${cap.toLocaleString()} ` +
      `sends remaining this month. Sending to ${recipientCount.toLocaleString()} email channels ` +
      `would overage by ${overageCount.toLocaleString()} — costing an extra $${overageCost.toFixed(2)}. ` +
      `Upgrade your plan or wait until next month.`,
    );
  }
}

export async function recordEmailSends(db: Db, orgId: string, count: number): Promise<void> {
  if (count === 0) return;
  await db
    .update(orgs)
    .set({ emailMsgsThisMonth: sql`${orgs.emailMsgsThisMonth} + ${count}` })
    .where(eq(orgs.id, orgId));
}
