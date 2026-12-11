import type { Db } from '../db/index.js';
import {
  claimBillingEvent,
  findInvoiceByReference,
  hasSeenBillingEvent,
  markInvoiceFailed,
  saveBillingCustomer,
} from '../repositories/billing-records.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { settlePaidInvoice } from './billing.js';
import type { PaymentEvent, PaymentProvider } from './payments/provider.js';
import { getProvider } from './payments/registry.js';

type Confirmed = { amountCents: number | null; status: string };

/** Applies one event. A payment is only believed after the provider confirms it by our reference and the amount matches. */
async function applyEvent(tx: Tx, provider: PaymentProvider, event: PaymentEvent, confirmed: Confirmed | null) {
  const invoice = await findInvoiceByReference(tx, event.reference);
  if (!invoice) return;
  if (event.type === 'payment_succeeded') {
    const real = confirmed?.status === 'succeeded' && confirmed.amountCents === invoice.amountCents;
    if (invoice.status === 'open' && real) await settlePaidInvoice(tx, invoice, event.providerPaymentId);
  } else if (event.type === 'payment_failed') {
    if (invoice.status === 'open') await markInvoiceFailed(tx, invoice.id, event.reason);
  } else if (event.type === 'method_saved') {
    await saveBillingCustomer(tx, {
      orgId: invoice.orgId,
      provider: provider.name,
      customerRef: event.customerRef,
      methodRef: event.methodRef,
    });
  }
}

/**
 * Checks the signature, then handles each event once. An event already stored is skipped, so a provider that sends
 * it again changes nothing. Throws InvalidSignatureError or UnknownProviderError.
 */
export async function handleBillingWebhook(
  db: Db,
  providerName: string,
  request: { rawBody: string; headers: Record<string, string> },
): Promise<{ handled: number; duplicates: number }> {
  const provider = getProvider(providerName);
  const events = provider.parseWebhook(request);
  let handled = 0;
  let duplicates = 0;
  for (const event of events) {
    if (await hasSeenBillingEvent(db, provider.name, event.eventId)) {
      duplicates += 1;
      continue;
    }
    const confirmed = event.type === 'payment_succeeded' ? await provider.lookupPayment(event.reference) : null;
    const first = await db.transaction(async (tx) => {
      if (!(await claimBillingEvent(tx, provider.name, event.eventId))) return false;
      await applyEvent(tx, provider, event, confirmed);
      return true;
    });
    if (first) handled += 1;
    else duplicates += 1;
  }
  return { handled, duplicates };
}
