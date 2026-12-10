import { eq } from 'drizzle-orm';
import { orgs, planConfigs } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getOrgPlan(db: Db, orgId: string): Promise<string> {
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { plan: true },
  });
  return org?.plan ?? 'trial';
}

/** The monthly credit block a plan includes for a messaging platform, or undefined when the plan has no such setting. */
export async function getPlanCreditMonthly(db: Db, plan: string, kind: 'viber' | 'whatsapp' | 'sms') {
  const [config] = await db
    .select({
      credits:
        kind === 'viber'
          ? planConfigs.viberCreditMonthly
          : kind === 'sms'
            ? planConfigs.smsCreditMonthly
            : planConfigs.whatsappCreditMonthly,
    })
    .from(planConfigs)
    .where(eq(planConfigs.plan, plan))
    .limit(1);
  return config?.credits;
}
