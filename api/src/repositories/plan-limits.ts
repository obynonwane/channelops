import { eq, count } from 'drizzle-orm';
import { orgs, planConfigs, channels } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getOrgPlan(db: Db, orgId: string): Promise<string> {
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { plan: true },
  });
  return org?.plan ?? 'trial';
}

export async function getChannelLimit(db: Db, plan: string): Promise<number> {
  const config = await db.query.planConfigs.findFirst({
    where: eq(planConfigs.plan, plan),
    columns: { maxChannels: true },
  });
  return config?.maxChannels ?? 5;
}

export async function countOrgChannels(db: Db, orgId: string): Promise<number> {
  const result = await db.select({ total: count() }).from(channels).where(eq(channels.orgId, orgId));
  return result[0]?.total ?? 0;
}

/**
 * Throws if adding `adding` channels would exceed the plan limit.
 * -1 means unlimited (enterprise). Defaults to adding=1.
 */
export async function assertChannelLimit(db: Db, orgId: string, adding = 1): Promise<void> {
  const plan = await getOrgPlan(db, orgId);
  const limit = await getChannelLimit(db, plan);
  if (limit === -1) return;
  const current = await countOrgChannels(db, orgId);
  if (current + adding > limit) {
    throw new Error(
      `Channel limit reached. Your ${plan} plan allows ${limit} channel${limit === 1 ? '' : 's'} and you have ${current}. Upgrade to add more.`,
    );
  }
}

/** How many more channels the organisation's plan allows; Infinity when the plan is unlimited. */
export async function getRemainingChannelCapacity(db: Db, orgId: string): Promise<number> {
  const plan = await getOrgPlan(db, orgId);
  const limit = await getChannelLimit(db, plan);
  if (limit === -1) return Infinity;
  return Math.max(0, limit - (await countOrgChannels(db, orgId)));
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
