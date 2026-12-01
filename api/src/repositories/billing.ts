import { desc, eq } from 'drizzle-orm';
import { billingTransactions, orgs, planConfigs, users } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listPlanPriceRows(db: Db) {
  return db
    .select({
      plan: planConfigs.plan,
      monthly: planConfigs.monthlyPriceCents,
      annualMonths: planConfigs.annualDiscountMonths,
    })
    .from(planConfigs);
}

export async function getOrgBilling(db: Db, orgId: string) {
  return db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: {
      plan: true,
      stripeSubscriptionId: true,
      stripeSubscriptionStatus: true,
      stripeCustomerId: true,
      trialEndsAt: true,
      subscriptionRenewsAt: true,
    },
  });
}

export async function activateSubscription(
  db: Db,
  orgId: string,
  data: { plan: string; customerId: string; subscriptionId: string; renewsAt: Date },
) {
  await db
    .update(orgs)
    .set({
      plan: data.plan,
      stripeCustomerId: data.customerId,
      stripeSubscriptionId: data.subscriptionId,
      stripeSubscriptionStatus: 'active',
      subscriptionRenewsAt: data.renewsAt,
    })
    .where(eq(orgs.id, orgId));
}

/** Moves the organisation back to the trial plan and clears its subscription. */
export async function cancelSubscription(db: Db, orgId: string) {
  await db
    .update(orgs)
    .set({
      plan: 'trial',
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      stripeSubscriptionStatus: 'canceled',
      subscriptionRenewsAt: null,
    })
    .where(eq(orgs.id, orgId));
}

export async function recordBillingTransaction(db: Db, data: typeof billingTransactions.$inferInsert) {
  await db.insert(billingTransactions).values(data);
}

export async function listBillingTransactions(db: Db, orgId: string, limit: number) {
  return db.query.billingTransactions.findMany({
    where: eq(billingTransactions.orgId, orgId),
    orderBy: [desc(billingTransactions.createdAt)],
    limit,
  });
}

/** The organisation's oldest user, who receives billing notices. */
export async function getOldestOrgUserContact(db: Db, orgId: string) {
  return db.query.users.findFirst({
    where: eq(users.orgId, orgId),
    columns: { email: true, name: true },
    orderBy: (u, { asc }) => [asc(u.createdAt)],
  });
}
