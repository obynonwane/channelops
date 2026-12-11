import { and, desc, eq, inArray, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import { billingCustomers, billingEvents, billingMethodUpdates, invoices, orgs, subscriptions } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type Subscription = typeof subscriptions.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;
export type BillingCustomer = typeof billingCustomers.$inferSelect;

export async function findSubscription(db: Db | Tx, orgId: string): Promise<Subscription | undefined> {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.orgId, orgId)).limit(1);
  return row;
}

export async function findBillingCustomer(
  db: Db | Tx,
  scope: { orgId: string; provider: string },
): Promise<BillingCustomer | undefined> {
  const [row] = await db
    .select()
    .from(billingCustomers)
    .where(and(eq(billingCustomers.orgId, scope.orgId), eq(billingCustomers.provider, scope.provider)))
    .limit(1);
  return row;
}

export async function saveBillingCustomer(
  db: Db | Tx,
  values: { orgId: string; provider: string; customerRef: string; methodRef: string },
): Promise<void> {
  await db
    .insert(billingCustomers)
    .values(values)
    .onConflictDoUpdate({
      target: [billingCustomers.orgId, billingCustomers.provider],
      set: { customerRef: values.customerRef, methodRef: values.methodRef, updatedAt: new Date() },
    });
}

export async function insertInvoice(db: Db | Tx, values: NewInvoice): Promise<Invoice> {
  const [row] = await db.insert(invoices).values(values).returning();
  if (!row) throw new Error('Invoice could not be saved');
  return row;
}

export async function findInvoiceByReference(db: Db | Tx, reference: string): Promise<Invoice | undefined> {
  const [row] = await db.select().from(invoices).where(eq(invoices.reference, reference)).limit(1);
  return row;
}

export async function listInvoices(db: Db, orgId: string, limit: number): Promise<Invoice[]> {
  return db.select().from(invoices).where(eq(invoices.orgId, orgId)).orderBy(desc(invoices.createdAt)).limit(limit);
}

/** True when this call settled the invoice, false when it was already paid (another path got there first). */
export async function markInvoicePaid(tx: Tx, invoiceId: string, providerPaymentId: string | null): Promise<boolean> {
  const changed = await tx
    .update(invoices)
    .set({ status: 'paid', providerPaymentId, paidAt: new Date(), failureReason: null })
    .where(and(eq(invoices.id, invoiceId), inArray(invoices.status, ['open', 'failed'])))
    .returning({ id: invoices.id });
  return changed.length > 0;
}

export async function markInvoiceRefunded(tx: Tx, invoiceId: string): Promise<void> {
  await tx
    .update(invoices)
    .set({ status: 'refunded' })
    .where(and(eq(invoices.id, invoiceId), eq(invoices.status, 'paid')));
}

/** Holds the subscription row until the transaction ends, so two charges for one organisation cannot be worked out at once. */
export async function lockSubscription(tx: Tx, orgId: string): Promise<Subscription | undefined> {
  const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.orgId, orgId)).for('update').limit(1);
  return row;
}

export async function findPendingInvoice(
  tx: Tx,
  scope: { orgId: string; kind: 'seat_added' | 'renewal'; periodStart?: Date },
): Promise<Invoice | undefined> {
  const [row] = await tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.orgId, scope.orgId),
        eq(invoices.kind, scope.kind),
        eq(invoices.status, 'open'),
        scope.periodStart ? eq(invoices.periodStart, scope.periodStart) : undefined,
      ),
    )
    .limit(1);
  return row;
}

export async function saveMethodUpdate(db: Db, values: { reference: string; orgId: string; provider: string }) {
  await db.insert(billingMethodUpdates).values(values);
}

export async function findMethodUpdate(db: Db | Tx, reference: string) {
  const [row] = await db
    .select()
    .from(billingMethodUpdates)
    .where(eq(billingMethodUpdates.reference, reference))
    .limit(1);
  return row;
}

export async function markInvoiceFailed(db: Db | Tx, invoiceId: string, reason: string): Promise<void> {
  await db.update(invoices).set({ status: 'failed', failureReason: reason }).where(eq(invoices.id, invoiceId));
}

export async function upsertSubscription(
  tx: Tx,
  values: Omit<typeof subscriptions.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<Subscription> {
  const [row] = await tx
    .insert(subscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: subscriptions.orgId,
      set: { ...values, status: 'active', cancelAtPeriodEnd: false, updatedAt: new Date() },
    })
    .returning();
  if (!row) throw new Error('Subscription could not be saved');
  return row;
}

export async function updateSubscription(
  tx: Tx,
  orgId: string,
  change: Partial<Pick<Subscription, 'seats' | 'periodStart' | 'periodEnd' | 'status' | 'cancelAtPeriodEnd'>>,
): Promise<void> {
  await tx
    .update(subscriptions)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(subscriptions.orgId, orgId));
}

/** Puts the organisation on the seat plan (an Enterprise organisation keeps its plan) with a clean payment record. */
export async function markOrgPaid(tx: Tx, orgId: string, renewsAt: Date): Promise<void> {
  await tx
    .update(orgs)
    .set({
      plan: sql`CASE WHEN ${orgs.plan} = 'enterprise' THEN ${orgs.plan} ELSE 'seat' END`,
      subscriptionRenewsAt: renewsAt,
      paymentFailedAt: null,
      paymentFailureCount: 0,
      readOnlyAt: null,
    })
    .where(eq(orgs.id, orgId));
}

/** True the first time an event is seen, false when it was already stored. Call inside the transaction that handles it. */
export async function claimBillingEvent(tx: Tx, provider: string, eventId: string): Promise<boolean> {
  const claimed = await tx
    .insert(billingEvents)
    .values({ provider, eventId })
    .onConflictDoNothing()
    .returning({ eventId: billingEvents.eventId });
  return claimed.length > 0;
}

export async function hasSeenBillingEvent(db: Db, provider: string, eventId: string): Promise<boolean> {
  const [row] = await db
    .select({ n: sql<number>`1` })
    .from(billingEvents)
    .where(and(eq(billingEvents.provider, provider), eq(billingEvents.eventId, eventId)))
    .limit(1);
  return row !== undefined;
}

/** Takes the billing-run lock until the transaction ends. False when another run holds it. */
export async function tryBillingRunLock(tx: Tx, scope: string): Promise<boolean> {
  const rows = await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${`billing-run:${scope}`})) as got`);
  return (rows as unknown as Array<{ got: boolean }>)[0]?.got === true;
}

/** How many active subscriptions use each provider. */
export async function countActiveSubscriptionsByProvider(db: Db | Tx): Promise<Record<string, number>> {
  const rows = await db
    .select({ provider: subscriptions.provider, n: sql<number>`count(*)::int` })
    .from(subscriptions)
    .where(eq(subscriptions.status, 'active'))
    .groupBy(subscriptions.provider);
  return Object.fromEntries(rows.map((r) => [r.provider, r.n]));
}

export type DueSubscription = {
  orgId: string;
  provider: string;
  cancelAtPeriodEnd: boolean;
  paymentFailedAt: Date | null;
  paymentFailureCount: number;
  readOnlyAt: Date | null;
};

/** Active subscriptions whose period has ended, with where their organisation stands on payment. */
export async function listDueSubscriptions(db: Db, now: Date, orgId?: string): Promise<DueSubscription[]> {
  return db
    .select({
      orgId: subscriptions.orgId,
      provider: subscriptions.provider,
      cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd,
      paymentFailedAt: orgs.paymentFailedAt,
      paymentFailureCount: orgs.paymentFailureCount,
      readOnlyAt: orgs.readOnlyAt,
    })
    .from(subscriptions)
    .innerJoin(orgs, eq(orgs.id, subscriptions.orgId))
    .where(
      and(
        eq(subscriptions.status, 'active'),
        lte(subscriptions.periodEnd, now),
        orgId ? eq(subscriptions.orgId, orgId) : undefined,
      ),
    );
}

/** Counts one more failed charge; the first failure starts the grace period. */
export async function recordPaymentFailure(
  db: Db,
  orgId: string,
  now: Date,
): Promise<{ failedAt: Date; count: number }> {
  const [row] = await db
    .update(orgs)
    .set({
      paymentFailedAt: sql`COALESCE(${orgs.paymentFailedAt}, ${now.toISOString()}::timestamptz)`,
      paymentFailureCount: sql`${orgs.paymentFailureCount} + 1`,
    })
    .where(eq(orgs.id, orgId))
    .returning({ failedAt: orgs.paymentFailedAt, count: orgs.paymentFailureCount });
  return { failedAt: row?.failedAt ?? now, count: row?.count ?? 1 };
}

/** True when this call made the organisation read-only, false when it already was. */
export async function markOrgReadOnly(db: Db | Tx, orgId: string, now: Date): Promise<boolean> {
  const changed = await db
    .update(orgs)
    .set({ readOnlyAt: now })
    .where(and(eq(orgs.id, orgId), isNull(orgs.readOnlyAt)))
    .returning({ id: orgs.id });
  return changed.length > 0;
}

/** The newest invoice that failed and has not been paid since, for the amount a customer still owes. */
export async function findOwedInvoice(db: Db | Tx, orgId: string): Promise<Invoice | undefined> {
  const [row] = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.orgId, orgId),
        eq(invoices.status, 'failed'),
        inArray(invoices.kind, ['renewal', 'seat_added']),
        sql`NOT EXISTS (SELECT 1 FROM invoices later WHERE later.org_id = ${invoices.orgId} AND later.status = 'paid' AND later.kind <> 'pack' AND later.created_at > ${invoices.createdAt})`,
      ),
    )
    .orderBy(desc(invoices.createdAt))
    .limit(1);
  return row;
}

/** A pack payment and a subscription payment wait separately, so one never blocks the other. */
export async function hasOpenInvoice(db: Db | Tx, orgId: string, scope: 'pack' | 'plan' = 'plan'): Promise<boolean> {
  const [row] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(
      and(
        eq(invoices.orgId, orgId),
        eq(invoices.status, 'open'),
        scope === 'pack' ? eq(invoices.kind, 'pack') : ne(invoices.kind, 'pack'),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export async function findOrgPaymentState(db: Db, orgId: string) {
  return db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: {
      plan: true,
      trialEndsAt: true,
      paymentFailedAt: true,
      readOnlyAt: true,
      trialPausedAt: true,
      trialPausedReason: true,
      trialDaysRemainingAtPause: true,
    },
  });
}

/** A payment page left open for this long is given up on, so it no longer blocks a new one or the next renewal. */
const STALE_OPEN_MS = 60 * 60 * 1000;

export async function expireStaleOpenInvoices(db: Db | Tx, orgId: string, now: Date): Promise<void> {
  await db
    .update(invoices)
    .set({ status: 'failed', failureReason: 'The payment page was not used' })
    .where(
      and(
        eq(invoices.orgId, orgId),
        eq(invoices.status, 'open'),
        lt(invoices.createdAt, new Date(now.getTime() - STALE_OPEN_MS)),
      ),
    );
}
