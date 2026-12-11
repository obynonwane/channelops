import { and, eq, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { creditWallets, orgs, subscriptions, users } from '../db/index.js';
import type { Db } from '../db/index.js';

/** The day of the month the organisation's periods start on: the subscription's billing day, or the day it was created while on trial. */
export async function findAnchorDay(db: Db, orgId: string): Promise<number | undefined> {
  const [sub] = await db
    .select({ anchorDay: subscriptions.anchorDay })
    .from(subscriptions)
    .where(eq(subscriptions.orgId, orgId))
    .limit(1);
  if (sub) return sub.anchorDay;
  const [org] = await db.select({ createdAt: orgs.createdAt }).from(orgs).where(eq(orgs.id, orgId)).limit(1);
  return org?.createdAt.getUTCDate();
}

export type SeatRef = { orgId: string; userId: string };

/** People who are still seats and have a wallet whose allowance period has ended or never started. */
export async function listSeatsWithEndedPeriod(db: Db, now: Date): Promise<SeatRef[]> {
  const rows = await db
    .selectDistinct({ orgId: creditWallets.orgId, userId: creditWallets.userId })
    .from(creditWallets)
    .innerJoin(users, eq(users.id, creditWallets.userId))
    .where(
      and(
        isNotNull(creditWallets.userId),
        or(isNull(creditWallets.allowancePeriodEnd), lte(creditWallets.allowancePeriodEnd, now)),
        isNull(users.deactivatedAt),
      ),
    );
  return rows.flatMap((r) => (r.userId ? [{ orgId: r.orgId, userId: r.userId }] : []));
}

/** Seats that do not have a wallet for every credit type yet. */
export async function listSeatsMissingWallets(db: Db, walletsPerSeat: number): Promise<SeatRef[]> {
  const rows = await db
    .select({ orgId: users.orgId, userId: users.id })
    .from(users)
    .leftJoin(creditWallets, eq(creditWallets.userId, users.id))
    .where(and(isNull(users.deactivatedAt), isNotNull(users.orgId)))
    .groupBy(users.id, users.orgId)
    .having(sql`count(${creditWallets.id}) < ${walletsPerSeat}`);
  return rows.flatMap((r) => (r.orgId ? [{ orgId: r.orgId, userId: r.userId }] : []));
}
