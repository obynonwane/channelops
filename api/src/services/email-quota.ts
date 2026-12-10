import { eq, sql } from 'drizzle-orm';
import { orgs, planConfigs, type Db } from '../db/index.js';
import { getSystemSetting } from '../db/lib/system-settings.js';

let _cachedOverageRate: number | null = null;

export async function getEmailOverageRate(): Promise<number> {
  if (_cachedOverageRate !== null) return _cachedOverageRate;
  const str = await getSystemSetting('email_overage_rate_per_thousand_cents');
  _cachedOverageRate = parseInt(str, 10) || 250;
  return _cachedOverageRate;
}

// Deprecated alias — kept for backward compatibility.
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
