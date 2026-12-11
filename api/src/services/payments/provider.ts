/** What every payment company adapter implements (ADR 0021). A provider only takes payments; ChannelOps owns the subscription. */

export type PaymentStatus = 'succeeded' | 'failed' | 'pending' | 'unknown';

export type PaymentEvent =
  | { type: 'payment_succeeded'; eventId: string; reference: string; providerPaymentId: string; amountCents: number }
  | { type: 'payment_failed'; eventId: string; reference: string; reason: string }
  | { type: 'refund_completed'; eventId: string; reference: string; providerPaymentId: string; amountCents: number }
  | { type: 'method_saved'; eventId: string; reference: string; customerRef: string; methodRef: string };

export type ChargeResult = {
  status: 'succeeded' | 'failed' | 'pending';
  providerPaymentId: string | null;
  reason?: string;
};

export interface PaymentProvider {
  readonly name: string;
  /** A hosted page where the customer pays the amount and the payment method is saved for later charges. */
  startCheckout(input: {
    reference: string;
    amountCents: number;
    customerEmail: string;
    returnUrl: string;
  }): Promise<{ url: string }>;
  chargeSavedMethod(input: {
    reference: string;
    amountCents: number;
    customerRef: string;
    methodRef: string;
  }): Promise<ChargeResult>;
  startMethodUpdate(input: { reference: string; customerRef: string; returnUrl: string }): Promise<{ url: string }>;
  refund(input: {
    providerPaymentId: string;
    amountCents: number;
    reference: string;
  }): Promise<{ status: 'completed' | 'pending' | 'failed' }>;
  /** Checks the signature on the raw body and returns our own events. Throws InvalidSignatureError when it does not match. */
  parseWebhook(input: { rawBody: string; headers: Record<string, string> }): PaymentEvent[];
  /** Asks the provider about a payment by our reference, so a webhook is never trusted on its own. */
  lookupPayment(reference: string): Promise<{
    status: PaymentStatus;
    providerPaymentId: string | null;
    amountCents: number | null;
    /** The payment method a confirmed payment saved, for a provider whose webhook does not carry it. */
    method?: { customerRef: string; methodRef: string };
  }>;
}

/** The provider cannot save a new payment method without taking a payment, so the customer starts a new payment instead. */
export class MethodUpdateUnsupportedError extends Error {
  constructor() {
    super('This payment provider cannot save a new card on its own. Start a new payment to use a different card.');
  }
}

export class InvalidSignatureError extends Error {
  constructor() {
    super('The webhook signature is not valid');
  }
}
