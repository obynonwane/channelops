import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  InvalidSignatureError,
  type ChargeResult,
  type PaymentEvent,
  type PaymentProvider,
  type PaymentStatus,
} from '../../services/payments/provider.js';

const SECRET = 'fake-webhook-secret';

type Recorded = {
  status: PaymentStatus;
  providerPaymentId: string | null;
  amountCents: number | null;
  method?: { customerRef: string; methodRef: string };
};

/** A payment provider that runs in memory. It is what the contract suite and the billing tests use; no test calls a live provider. */
export class FakePaymentProvider implements PaymentProvider {
  constructor(readonly name: string = 'fake') {}
  readonly payments = new Map<string, Recorded>();
  readonly charges: Array<{ reference: string; amountCents: number; customerRef: string; methodRef: string }> = [];
  nextChargeFails: string | null = null;
  nextChargePending = false;
  checkoutFails = false;
  private counter = 0;

  async startCheckout(input: { reference: string; amountCents: number }): Promise<{ url: string }> {
    if (this.checkoutFails) throw new Error('provider down');
    return { url: `https://fake.test/pay/${input.reference}?amount=${input.amountCents}` };
  }

  async chargeSavedMethod(input: {
    reference: string;
    amountCents: number;
    customerRef: string;
    methodRef: string;
  }): Promise<ChargeResult> {
    this.charges.push(input);
    if (this.nextChargePending) {
      this.nextChargePending = false;
      this.payments.set(input.reference, {
        status: 'pending',
        providerPaymentId: null,
        amountCents: input.amountCents,
      });
      return { status: 'pending', providerPaymentId: null };
    }
    if (this.nextChargeFails) {
      const reason = this.nextChargeFails;
      this.nextChargeFails = null;
      this.payments.set(input.reference, { status: 'failed', providerPaymentId: null, amountCents: input.amountCents });
      return { status: 'failed', providerPaymentId: null, reason };
    }
    const providerPaymentId = `pay_${++this.counter}`;
    this.payments.set(input.reference, { status: 'succeeded', providerPaymentId, amountCents: input.amountCents });
    return { status: 'succeeded', providerPaymentId };
  }

  async startMethodUpdate(input: { reference: string }): Promise<{ url: string }> {
    return { url: `https://fake.test/method/${input.reference}` };
  }

  async refund(input: { providerPaymentId: string }): Promise<{ status: 'completed' | 'pending' | 'failed' }> {
    return this.payments.size > 0 && input.providerPaymentId ? { status: 'completed' } : { status: 'failed' };
  }

  parseWebhook(input: { rawBody: string; headers: Record<string, string> }): PaymentEvent[] {
    const given = Buffer.from(input.headers['x-fake-signature'] ?? '', 'hex');
    const expected = createHmac('sha256', SECRET).update(input.rawBody).digest();
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new InvalidSignatureError();
    return JSON.parse(input.rawBody) as PaymentEvent[];
  }

  async lookupPayment(reference: string): Promise<Recorded> {
    return this.payments.get(reference) ?? { status: 'unknown', providerPaymentId: null, amountCents: null };
  }

  /** A webhook body with a valid signature, as the provider would send it. */
  signed(events: PaymentEvent[]): { rawBody: string; headers: Record<string, string> } {
    const rawBody = JSON.stringify(events);
    return { rawBody, headers: { 'x-fake-signature': createHmac('sha256', SECRET).update(rawBody).digest('hex') } };
  }

  /** The provider records that a payment failed, so a lookup confirms the failure. */
  recordFailed(reference: string): void {
    this.payments.set(reference, { status: 'failed', providerPaymentId: null, amountCents: null });
  }

  /** The provider records that a customer paid, so a lookup confirms it. */
  recordPaid(
    reference: string,
    amountCents: number,
    providerPaymentId = `pay_${++this.counter}`,
    method?: { customerRef: string; methodRef: string },
  ): string {
    this.payments.set(reference, { status: 'succeeded', providerPaymentId, amountCents, ...(method && { method }) });
    return providerPaymentId;
  }
}
