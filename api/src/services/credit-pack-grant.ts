import type { CreditType } from '../lib/credit-types.js';
import type { Invoice } from '../repositories/billing-records.js';
import { findPackPurchase } from '../repositories/credit-purchases.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { isActiveMember } from '../repositories/seats.js';
import { grantCredits } from './credits.js';

/** The person it was bought for, or the shared reserve when it was bought for the reserve or that person has since left. */
async function recipient(tx: Tx, purchase: { orgId: string; userId: string | null; toReserve: boolean }) {
  if (purchase.toReserve || !purchase.userId) return null;
  return (await isActiveMember(tx, purchase.orgId, purchase.userId)) ? purchase.userId : null;
}

/** Adds a paid pack's credits as top-up credits; the ledger row names the provider and its payment id. */
export async function grantPackCredits(tx: Tx, invoice: Invoice, providerPaymentId: string | null): Promise<void> {
  const purchase = await findPackPurchase(tx, invoice.id);
  if (!purchase) {
    console.error(`[billing] pack invoice ${invoice.reference} was paid but has no purchase record`);
    return;
  }
  await grantCredits(tx, {
    orgId: purchase.orgId,
    userId: await recipient(tx, purchase),
    type: purchase.creditType as CreditType,
    bucket: 'topup',
    amount: purchase.credits,
    reason: 'purchase',
    ...(purchase.boughtBy && { actorUserId: purchase.boughtBy }),
    reference: `${invoice.provider}:${providerPaymentId ?? invoice.reference}`,
  });
}
