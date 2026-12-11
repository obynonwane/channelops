import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  InvalidSignatureError,
  MethodUpdateUnsupportedError,
  type ChargeResult,
  type PaymentEvent,
  type PaymentProvider,
  type PaymentStatus,
} from './provider.js';

const BASE_URL = 'https://api.flutterwave.com/v3';
const TIMEOUT_MS = 30_000;
const CURRENCY = 'USD';
const NEEDS_CUSTOMER = 'The card needs the customer to confirm the payment';

export type FlutterwaveConfig = { secretKey: string; webhookHash: string; merchantCountry: string };

/** A field that is missing, null or of an unexpected type is read as missing, so one odd field never hides the rest of an answer. */
const loose = <T extends z.ZodTypeAny>(type: T) => type.nullish().catch(undefined);
const amount = z.union([z.number(), z.string().transform(Number)]).refine(Number.isFinite);

const dataSchema = z.object({
  id: loose(z.union([z.number(), z.string()])),
  link: loose(z.string()),
  tx_ref: loose(z.string()),
  amount: loose(amount),
  currency: loose(z.string()),
  status: loose(z.string()),
  processor_response: loose(z.string()),
  auth_model: loose(z.string()),
  meta: loose(z.object({ authorization: loose(z.object({ mode: loose(z.string()) })) })),
  customer: loose(z.object({ email: loose(z.string()) })),
  card: loose(z.object({ token: loose(z.string()) })),
});
const answerSchema = z.object({ status: loose(z.string()), message: loose(z.string()), data: loose(dataSchema) });
const webhookSchema = z.object({ event: loose(z.string()), data: loose(dataSchema) });

type Data = z.infer<typeof dataSchema>;
type Answer = { http: number; status: string | undefined; message: string | undefined; data: Data | null };

/** A rejected key, a rate limit or an outage is not the customer's card failing: the run reports it and tries again later. */
function assertReachable(answer: Answer): void {
  const { http } = answer;
  if (http === 401 || http === 403 || http === 429 || http >= 500) {
    throw new Error(`Flutterwave could not be used right now (answer ${http})`);
  }
}

const toCents = (data: Data): number | null =>
  data.currency === CURRENCY && typeof data.amount === 'number' ? Math.round(data.amount * 100) : null;
const toDollars = (cents: number): number => cents / 100;

function paymentStatus(status: string | null | undefined): PaymentStatus {
  if (status === 'successful') return 'succeeded';
  if (status === 'failed' || status === 'cancelled') return 'failed';
  return 'pending';
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Flutterwave API v3. See docs/work/DEV-092-seat-based-plan/notes/flutterwave.md for what each call is built on. */
export class FlutterwaveProvider implements PaymentProvider {
  readonly name = 'flutterwave';

  constructor(private readonly config: FlutterwaveConfig) {}

  private async call(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>): Promise<Answer> {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.config.secretKey}`, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const parsed = answerSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success && res.ok) throw new Error('Flutterwave answered with something unexpected');
    const answer = parsed.success ? parsed.data : {};
    return {
      http: res.status,
      status: answer.status ?? undefined,
      message: answer.message ?? undefined,
      data: answer.data ?? null,
    };
  }

  async startCheckout(input: {
    reference: string;
    amountCents: number;
    customerEmail: string;
    returnUrl: string;
  }): Promise<{ url: string }> {
    const link = await this.call('POST', '/payments', {
      tx_ref: input.reference,
      amount: toDollars(input.amountCents),
      currency: CURRENCY,
      redirect_url: input.returnUrl,
      customer: { email: input.customerEmail },
      payment_options: 'card',
    });
    const url = link.data?.link;
    if (link.status !== 'success' || !url) throw new Error('The payment page could not be opened');
    return { url };
  }

  async chargeSavedMethod(input: {
    reference: string;
    amountCents: number;
    customerRef: string;
    methodRef: string;
  }): Promise<ChargeResult> {
    const answer = await this.call('POST', '/tokenized-charges', {
      token: input.methodRef,
      email: input.customerRef,
      currency: CURRENCY,
      country: this.config.merchantCountry,
      amount: toDollars(input.amountCents),
      tx_ref: input.reference,
    });
    assertReachable(answer);
    const data = answer.data;
    if (answer.status !== 'success' || !data) {
      return { status: 'failed', providerPaymentId: null, reason: answer.message ?? 'The payment was refused' };
    }
    return chargeResult(data);
  }

  async startMethodUpdate(_input: {
    reference: string;
    customerRef: string;
    returnUrl: string;
  }): Promise<{ url: string }> {
    throw new MethodUpdateUnsupportedError();
  }

  async refund(input: {
    providerPaymentId: string;
    amountCents: number;
    reference: string;
  }): Promise<{ status: 'completed' | 'pending' | 'failed' }> {
    if (!/^\d+$/.test(input.providerPaymentId)) return { status: 'failed' };
    const answer = await this.call('POST', `/transactions/${input.providerPaymentId}/refund`, {
      amount: toDollars(input.amountCents),
    });
    assertReachable(answer);
    if (answer.status !== 'success') return { status: 'failed' };
    return { status: answer.data?.status === 'completed' ? 'completed' : 'pending' };
  }

  parseWebhook(input: { rawBody: string; headers: Record<string, string> }): PaymentEvent[] {
    const given = input.headers['verif-hash'] ?? '';
    if (!this.config.webhookHash || !sameSecret(given, this.config.webhookHash)) throw new InvalidSignatureError();
    let json: unknown;
    try {
      json = JSON.parse(input.rawBody);
    } catch {
      return [];
    }
    const parsed = webhookSchema.safeParse(json);
    if (!parsed.success || parsed.data.event !== 'charge.completed' || !parsed.data.data) return [];
    const event = chargeEvent(parsed.data.data);
    return event ? [event] : [];
  }

  async lookupPayment(reference: string): Promise<{
    status: PaymentStatus;
    providerPaymentId: string | null;
    amountCents: number | null;
    method?: { customerRef: string; methodRef: string };
  }> {
    const answer = await this.call('GET', `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`);
    assertReachable(answer);
    const data = answer.data;
    if (answer.status !== 'success' || !data) return { status: 'unknown', providerPaymentId: null, amountCents: null };
    const status = paymentStatus(data.status);
    const email = data.customer?.email;
    const token = data.card?.token;
    return {
      status,
      providerPaymentId: data.id == null ? null : String(data.id),
      amountCents: toCents(data),
      ...(status === 'succeeded' && email && token && { method: { customerRef: email, methodRef: token } }),
    };
  }
}

function chargeResult(data: Data): ChargeResult {
  const providerPaymentId = data.id == null ? null : String(data.id);
  if (data.status === 'successful') return { status: 'succeeded', providerPaymentId };
  if (data.status === 'failed') {
    return { status: 'failed', providerPaymentId: null, reason: data.processor_response ?? 'The card was declined' };
  }
  const needsCustomer = data.meta?.authorization?.mode === 'redirect' || data.auth_model?.startsWith('VBV');
  if (needsCustomer) return { status: 'failed', providerPaymentId: null, reason: NEEDS_CUSTOMER };
  return { status: 'pending', providerPaymentId };
}

function chargeEvent(data: Data): PaymentEvent | null {
  if (data.currency !== CURRENCY || !data.tx_ref || data.id == null) return null;
  const eventId = `charge.completed:${data.id}:${data.status}`;
  if (data.status === 'successful') {
    const amountCents = toCents(data);
    if (amountCents === null) return null;
    return {
      type: 'payment_succeeded',
      eventId,
      reference: data.tx_ref,
      providerPaymentId: String(data.id),
      amountCents,
    };
  }
  if (data.status === 'failed') {
    return {
      type: 'payment_failed',
      eventId,
      reference: data.tx_ref,
      reason: data.processor_response ?? 'The payment failed',
    };
  }
  return null;
}

/**
 * The provider when a secret key and a webhook hash are set: without the hash no payment could be recorded.
 * The merchant country is the country of the Flutterwave business account.
 */
export function flutterwaveFromEnv(env: Record<string, string | undefined>): FlutterwaveProvider | undefined {
  const secretKey = env['FLUTTER_WAVE_SECRET_KEY'];
  const webhookHash = env['FLUTTER_WAVE_WEBHOOK_HASH'];
  if (!secretKey || !webhookHash) return undefined;
  return new FlutterwaveProvider({
    secretKey,
    webhookHash,
    merchantCountry: env['FLUTTER_WAVE_MERCHANT_COUNTRY'] || 'NG',
  });
}
