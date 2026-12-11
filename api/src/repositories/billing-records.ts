import { and, desc, eq, sql } from 'drizzle-orm';
import { billingCustomers, billingEvents, invoices, orgs, subscriptions } from '../db/index.js';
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

export async function markInvoicePaid(tx: Tx, invoiceId: string, providerPaymentId: string | null): Promise<void> {
  await tx
    .update(invoices)
    .set({ status: 'paid', providerPaymentId, paidAt: new Date(), failureReason: null })
    .where(eq(invoices.id, invoiceId));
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
    .onConflictDoUpdate({ target: subscriptions.orgId, set: { ...values, status: 'active', updatedAt: new Date() } })
    .returning();
  if (!row) throw new Error('Subscription could not be saved');
  return row;
}

export async function updateSubscription(
  tx: Tx,
  orgId: string,
  change: Partial<Pick<Subscription, 'seats' | 'periodStart' | 'periodEnd'>>,
): Promise<void> {
  await tx
    .update(subscriptions)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(subscriptions.orgId, orgId));
}

/** Puts the organisation on the seat plan with a clean payment record. */
export async function markOrgPaid(tx: Tx, orgId: string, renewsAt: Date): Promise<void> {
  await tx
    .update(orgs)
    .set({
      plan: 'seat',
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
