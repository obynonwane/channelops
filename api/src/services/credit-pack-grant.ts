import type { CreditType } from '../lib/credit-types.js';
import type { Invoice } from '../repositories/billing-records.js';
import { findPackPurchase } from '../repositories/credit-purchases.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { grantCredits } from './credits.js';

/** Adds a paid pack's credits as top-up credits; the ledger row names the provider and its payment id. */
export async function grantPackCredits(tx: Tx, invoice: Invoice, providerPaymentId: string | null): Promise<void> {
  const purchase = await findPackPurchase(tx, invoice.id);
  if (!purchase) {
    console.error(`[billing] pack invoice ${invoice.reference} was paid but has no purchase record`);
    return;
  }
  await grantCredits(tx, {
    orgId: purchase.orgId,
    userId: purchase.toReserve ? null : purchase.userId,
    type: purchase.creditType as CreditType,
    bucket: 'topup',
    amount: purchase.credits,
    reason: 'purchase',
    ...(purchase.boughtBy && { actorUserId: purchase.boughtBy }),
    reference: `${invoice.provider}:${providerPaymentId ?? invoice.reference}`,
  });
}
