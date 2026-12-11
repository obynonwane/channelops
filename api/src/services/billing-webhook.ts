import type { Db } from '../db/index.js';
import {
  claimBillingEvent,
  findBillingCustomer,
  findInvoiceByReference,
  findMethodUpdate,
  hasSeenBillingEvent,
  markInvoiceFailed,
  markInvoiceRefunded,
  saveBillingCustomer,
  type Invoice,
} from '../repositories/billing-records.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { settlePaidInvoice } from './billing.js';
import type { PaymentEvent, PaymentProvider } from './payments/provider.js';
import { getProvider } from './payments/registry.js';

type Confirmed = {
  amountCents: number | null;
  status: string;
  method?: { customerRef: string; methodRef: string } | undefined;
};

/** The provider has not yet confirmed a payment it announced. Nothing is stored, so its next delivery is handled afresh. */
export class UnconfirmedPaymentError extends Error {
  constructor(reference: string) {
    super(`The payment ${reference} is not confirmed yet`);
  }
}

/** The provider's answer when it confirms the payment for the invoice amount. Throws while the payment is still being processed. */
function confirmedFor(invoice: Invoice, reference: string, confirmed: Confirmed | null): Confirmed | null {
  if (confirmed?.status === 'pending' || confirmed?.status === 'unknown') throw new UnconfirmedPaymentError(reference);
  if (confirmed?.status !== 'succeeded' || confirmed.amountCents !== invoice.amountCents) {
    console.error(
      `[billing] payment ${reference} was announced but the provider does not confirm it for the invoice amount`,
    );
    return null;
  }
  return confirmed;
}

/** A payment is only believed after the provider confirms it by our reference and the amount matches. */
async function applyPayment(
  tx: Tx,
  provider: PaymentProvider,
  invoice: Invoice,
  event: PaymentEvent,
  confirmed: Confirmed | null,
): Promise<void> {
  if (event.type !== 'payment_succeeded' || invoice.status === 'paid') return;
  const paid = confirmedFor(invoice, event.reference, confirmed);
  if (!paid) return;
  if (paid.method && invoice.kind !== 'pack')
    await saveBillingCustomer(tx, { orgId: invoice.orgId, provider: provider.name, ...paid.method });
  await settlePaidInvoice(tx, invoice, event.providerPaymentId);
  if (
    invoice.kind === 'signup' &&
    !(await findBillingCustomer(tx, { orgId: invoice.orgId, provider: provider.name }))
  ) {
    console.error(
      `[billing] ${provider.name} confirmed the first payment of ${invoice.orgId} but reported no saved card, so renewals cannot be charged`,
    );
  }
}

async function applyMethodSaved(
  tx: Tx,
  provider: PaymentProvider,
  event: Extract<PaymentEvent, { type: 'method_saved' }>,
): Promise<void> {
  const invoice = await findInvoiceByReference(tx, event.reference);
  if (invoice?.kind === 'pack') return;
  const orgId = invoice?.orgId ?? (await findMethodUpdate(tx, event.reference))?.orgId;
  if (!orgId) return;
  await saveBillingCustomer(tx, {
    orgId,
    provider: provider.name,
    customerRef: event.customerRef,
    methodRef: event.methodRef,
  });
}

async function applyInvoiceEvent(
  tx: Tx,
  provider: PaymentProvider,
  invoice: Invoice,
  event: PaymentEvent,
  confirmed: Confirmed | null,
) {
  if (event.type === 'payment_succeeded') await applyPayment(tx, provider, invoice, event, confirmed);
  else if (event.type === 'payment_failed') {
    if (invoice.status === 'open' && confirmed?.status === 'failed')
      await markInvoiceFailed(tx, invoice.id, event.reason);
  } else if (event.type === 'refund_completed' && event.amountCents === invoice.amountCents) {
    await markInvoiceRefunded(tx, invoice.id);
  }
}

async function applyEvent(tx: Tx, provider: PaymentProvider, event: PaymentEvent, confirmed: Confirmed | null) {
  if (event.type === 'method_saved') return applyMethodSaved(tx, provider, event);
  const invoice = await findInvoiceByReference(tx, event.reference);
  if (invoice) await applyInvoiceEvent(tx, provider, invoice, event, confirmed);
}

/**
 * Checks the signature, then handles each event once. An event already stored is skipped, so a provider that sends
 * it again changes nothing. Throws InvalidSignatureError, UnknownProviderError or UnconfirmedPaymentError.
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
    const confirmed =
      event.type === 'payment_succeeded' || event.type === 'payment_failed'
        ? await provider.lookupPayment(event.reference)
        : null;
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
