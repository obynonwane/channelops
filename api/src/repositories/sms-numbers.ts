import { and, eq } from 'drizzle-orm';
import { orgs, planConfigs, smsCreditAccounts, smsCreditTransactions, smsNumbers } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getActiveSmsNumber(db: Db, orgId: string) {
  const [number] = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.orgId, orgId), eq(smsNumbers.status, 'active')))
    .limit(1);
  return number;
}

/** The organisation's plan (starter when unset) and that plan's price in credits to reserve a number for 3, 6 or 12 months. */
export async function getSmsReservationCosts(db: Db, orgId: string) {
  const [org] = await db.select({ plan: orgs.plan }).from(orgs).where(eq(orgs.id, orgId)).limit(1);
  const plan = org?.plan ?? 'starter';
  const [config] = await db
    .select({
      cost3mo: planConfigs.smsReservationCost3mo,
      cost6mo: planConfigs.smsReservationCost6mo,
      cost12mo: planConfigs.smsReservationCost12mo,
    })
    .from(planConfigs)
    .where(eq(planConfigs.plan, plan))
    .limit(1);
  return config;
}

/** Deducts the reservation from the credit balance, records it, and saves the newly provisioned number, together. */
export async function activateSmsNumber(
  db: Db,
  orgId: string,
  data: {
    cost: number;
    newBalance: number;
    months: number;
    twilioNumberSid: string;
    phoneNumber: string;
    expiresAt: Date;
    now: Date;
  },
) {
  await db.transaction(async (tx) => {
    await tx
      .update(smsCreditAccounts)
      .set({ balance: data.newBalance, updatedAt: data.now })
      .where(eq(smsCreditAccounts.orgId, orgId));
    await tx.insert(smsCreditTransactions).values({
      orgId,
      type: 'number_reservation',
      amount: -data.cost,
      balanceAfter: data.newBalance,
      description: `Reserved SMS number for ${data.months} months`,
    });
    await tx.insert(smsNumbers).values({
      orgId,
      twilioNumberSid: data.twilioNumberSid,
      phoneNumber: data.phoneNumber,
      status: 'active',
      expiresAt: data.expiresAt,
    });
  });
}

/** Deducts the renewal from the credit balance, records it, and extends the number's expiry, together. */
export async function renewSmsNumber(
  db: Db,
  orgId: string,
  data: { numberId: string; cost: number; newBalance: number; months: number; newExpiresAt: Date; now: Date },
) {
  await db.transaction(async (tx) => {
    await tx
      .update(smsCreditAccounts)
      .set({ balance: data.newBalance, updatedAt: data.now })
      .where(eq(smsCreditAccounts.orgId, orgId));
    await tx.insert(smsCreditTransactions).values({
      orgId,
      type: 'number_renewal',
      amount: -data.cost,
      balanceAfter: data.newBalance,
      description: `Renewed SMS number for ${data.months} months`,
    });
    await tx
      .update(smsNumbers)
      .set({ expiresAt: data.newExpiresAt, updatedAt: data.now })
      .where(and(eq(smsNumbers.id, data.numberId), eq(smsNumbers.orgId, orgId)));
  });
}

export async function releaseSmsNumber(db: Db, orgId: string, numberId: string, now: Date) {
  await db
    .update(smsNumbers)
    .set({ status: 'released', releasedAt: now, updatedAt: now })
    .where(and(eq(smsNumbers.id, numberId), eq(smsNumbers.orgId, orgId)));
}
