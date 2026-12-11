/** The Flutterwave adapter against a pretend Flutterwave: no test calls the live service. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FlutterwaveProvider, flutterwaveFromEnv } from '../services/payments/flutterwave.js';
import {
  InvalidSignatureError,
  MethodUpdateUnsupportedError,
  type PaymentEvent,
} from '../services/payments/provider.js';
import { runProviderContract } from './helpers/provider-contract.js';

const SECRET = 'test-secret-key';
const HASH = 'test-webhook-hash';
const GOOD_TOKEN = 'tok-good';
const GOOD_EMAIL = 'buyer@example.com';

type Tx = {
  id: number;
  tx_ref: string;
  amount: number;
  currency: string;
  status: string;
  email: string;
  token?: string;
};
type Call = { method: string; path: string; headers: Record<string, string>; body: Record<string, unknown> | null };

class PretendFlutterwave {
  readonly txs = new Map<string, Tx>();
  readonly calls: Call[] = [];
  nextCharge: 'ok' | 'declined' | 'needs-3ds' | 'down' = 'ok';
  private id = 1000;

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v3/, '');
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    this.calls.push({
      method: init?.method ?? 'GET',
      path: path + url.search,
      headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)),
      body,
    });
    return this.route(path, url, body ?? {});
  };

  private route(path: string, url: URL, body: Record<string, unknown>): Response {
    if (path === '/payments') return this.checkout(body);
    if (path === '/tokenized-charges') return this.charge(body);
    if (path === '/transactions/verify_by_reference') return this.verify(url.searchParams.get('tx_ref') ?? '');
    if (/^\/transactions\/\d+\/refund$/.test(path)) return json({ status: 'success', data: { status: 'completed' } });
    return json({ status: 'error', message: 'not found' }, 404);
  }

  private checkout(body: Record<string, unknown>): Response {
    const ref = String(body['tx_ref']);
    const email = String((body['customer'] as { email: string }).email);
    this.txs.set(ref, {
      id: ++this.id,
      tx_ref: ref,
      amount: Number(body['amount']),
      currency: String(body['currency']),
      status: 'pending',
      email,
    });
    return json({
      status: 'success',
      message: 'Hosted Link',
      data: { link: `https://checkout.flutterwave.test/pay/${ref}` },
    });
  }

  private charge(body: Record<string, unknown>): Response {
    if (this.nextCharge === 'down') return json({ status: 'error', message: 'Service unavailable' }, 503);
    if (body['token'] !== GOOD_TOKEN || body['email'] !== GOOD_EMAIL) {
      return json({ status: 'error', message: 'Wrong token or email passed', data: null }, 400);
    }
    const ref = String(body['tx_ref']);
    const status = this.nextCharge === 'ok' ? 'successful' : this.nextCharge === 'declined' ? 'failed' : 'pending';
    const tx: Tx = {
      id: ++this.id,
      tx_ref: ref,
      amount: Number(body['amount']),
      currency: String(body['currency']),
      status,
      email: GOOD_EMAIL,
      token: GOOD_TOKEN,
    };
    this.txs.set(ref, tx);
    const data: Record<string, unknown> = {
      ...tx,
      processor_response: status === 'failed' ? 'Card declined' : 'Approved',
    };
    if (this.nextCharge === 'needs-3ds') {
      data['auth_model'] = 'VBVSECURECODE';
      data['meta'] = { authorization: { mode: 'redirect', redirect: 'https://secure.flutterwave.test/3ds' } };
    }
    this.nextCharge = 'ok';
    return json({ status: 'success', message: 'Charge initiated', data });
  }

  private verify(ref: string): Response {
    const tx = this.txs.get(ref);
    if (!tx)
      return json(
        { status: 'error', message: 'No transaction was found for this transaction reference', data: null },
        400,
      );
    const { email, token, ...rest } = tx;
    return json({ status: 'success', data: { ...rest, customer: { email }, card: { token, last_4digits: '4246' } } });
  }

  pay(ref: string, token = GOOD_TOKEN): void {
    const tx = this.txs.get(ref);
    if (tx) Object.assign(tx, { status: 'successful', token });
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let flw: PretendFlutterwave;
const make = (over: Partial<ConstructorParameters<typeof FlutterwaveProvider>[0]> = {}) =>
  new FlutterwaveProvider({ secretKey: SECRET, webhookHash: HASH, merchantCountry: 'NG', ...over });

beforeEach(() => {
  flw = new PretendFlutterwave();
  vi.stubGlobal('fetch', flw.fetch);
});
afterEach(() => vi.unstubAllGlobals());

function chargeCompleted(event: PaymentEvent): Record<string, unknown> {
  if (event.type === 'payment_succeeded') {
    return {
      event: 'charge.completed',
      data: {
        id: event.providerPaymentId,
        tx_ref: event.reference,
        amount: event.amountCents / 100,
        currency: 'USD',
        status: 'successful',
      },
    };
  }
  if (event.type === 'payment_failed') {
    return {
      event: 'charge.completed',
      data: {
        id: 77,
        tx_ref: event.reference,
        amount: 10,
        currency: 'USD',
        status: 'failed',
        processor_response: event.reason,
      },
    };
  }
  throw new Error('Flutterwave sends no other events');
}

runProviderContract('flutterwave', () => {
  const provider = make();
  return {
    provider,
    savedMethod: () => ({ customerRef: GOOD_EMAIL, methodRef: GOOD_TOKEN }),
    failNextCharge: () => {
      flw.nextCharge = 'declined';
    },
    signed: (events) => ({
      rawBody: JSON.stringify(events[0] ? chargeCompleted(events[0]) : { event: 'ping' }),
      headers: { 'verif-hash': HASH },
    }),
    unsigned: () => ({ 'verif-hash': 'not-the-hash' }),
    bodyIsSigned: false,
    methodUpdate: 'unsupported',
    eventIds: 'own',
  };
});

describe('flutterwave: checkout', () => {
  it('opens a hosted card payment in dollars with our reference and sends the secret key', async () => {
    const { url } = await make().startCheckout({
      reference: 'inv-1',
      amountCents: 1999,
      customerEmail: GOOD_EMAIL,
      returnUrl: 'https://app.example.com/billing',
    });
    expect(url).toBe('https://checkout.flutterwave.test/pay/inv-1');
    const call = flw.calls[0]!;
    expect(call).toMatchObject({ method: 'POST', path: '/payments' });
    expect(call.headers['Authorization']).toBe(`Bearer ${SECRET}`);
    expect(call.body).toMatchObject({
      tx_ref: 'inv-1',
      amount: 19.99,
      currency: 'USD',
      redirect_url: 'https://app.example.com/billing',
      customer: { email: GOOD_EMAIL },
      payment_options: 'card',
    });
  });

  it('says so in plain words when Flutterwave refuses', async () => {
    vi.stubGlobal('fetch', async () => json({ status: 'error', message: 'Invalid key' }, 401));
    await expect(
      make().startCheckout({
        reference: 'inv-1',
        amountCents: 100,
        customerEmail: GOOD_EMAIL,
        returnUrl: 'https://x.test/',
      }),
    ).rejects.toThrow(/payment page/i);
  });
});

describe('flutterwave: charging a saved card', () => {
  const charge = (reference = 'inv-2', amountCents = 2500) =>
    make().chargeSavedMethod({ reference, amountCents, customerRef: GOOD_EMAIL, methodRef: GOOD_TOKEN });

  it('sends the token, the email of the first payment, dollars and the merchant country', async () => {
    const result = await charge('inv-2', 1999);
    expect(result).toMatchObject({ status: 'succeeded' });
    expect(flw.calls[0]!.body).toMatchObject({
      token: GOOD_TOKEN,
      email: GOOD_EMAIL,
      currency: 'USD',
      country: 'NG',
      amount: 19.99,
      tx_ref: 'inv-2',
    });
  });

  it('reports a card that needs the customer to confirm it as a failed payment, because nobody can confirm a renewal', async () => {
    flw.nextCharge = 'needs-3ds';
    const result = await charge();
    expect(result).toMatchObject({ status: 'failed', providerPaymentId: null });
    expect(result.reason).toBe('The card needs the customer to confirm the payment');
  });

  it("reports a wrong token as a failed payment with Flutterwave's own words", async () => {
    const result = await make().chargeSavedMethod({
      reference: 'inv-3',
      amountCents: 100,
      customerRef: GOOD_EMAIL,
      methodRef: 'nope',
    });
    expect(result).toMatchObject({ status: 'failed', reason: 'Wrong token or email passed' });
  });

  it('throws, so the run reports it and tries again later, when Flutterwave is down', async () => {
    flw.nextCharge = 'down';
    await expect(charge()).rejects.toThrow();
  });
});

describe('flutterwave: odd answers and trouble reaching Flutterwave', () => {
  const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', async () => json(body, status));
  const charge = () =>
    make().chargeSavedMethod({ reference: 'inv-9', amountCents: 100, customerRef: GOOD_EMAIL, methodRef: GOOD_TOKEN });

  it('still reads a successful charge when a field it does not need is null or of another type', async () => {
    answer(200, {
      status: 'success',
      data: {
        id: 9,
        status: 'successful',
        amount: '1.00',
        meta: null,
        processor_response: null,
        card: { token: null },
      },
    });
    expect(await charge()).toEqual({ status: 'succeeded', providerPaymentId: '9' });
  });

  it('throws, instead of calling a good answer a refusal, when a successful answer cannot be read', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>oops</html>', { status: 200 }));
    await expect(charge()).rejects.toThrow(/unexpected/);
  });

  it.each([401, 403, 429, 502])("does not blame the customer's card when Flutterwave answers %i", async (code) => {
    answer(code, { status: 'error', message: 'No' });
    await expect(charge()).rejects.toThrow(/could not be used/);
    await expect(make().lookupPayment('inv-9')).rejects.toThrow(/could not be used/);
    await expect(make().refund({ providerPaymentId: '1', amountCents: 100, reference: 'r' })).rejects.toThrow(
      /could not be used/,
    );
  });
});

describe('flutterwave: looking a payment up by our reference', () => {
  it('returns the dollars as cents and the saved card, with the email as the customer', async () => {
    await make().startCheckout({
      reference: 'inv-4',
      amountCents: 1999,
      customerEmail: GOOD_EMAIL,
      returnUrl: 'https://x.test/',
    });
    flw.pay('inv-4');
    expect(await make().lookupPayment('inv-4')).toEqual({
      status: 'succeeded',
      providerPaymentId: String(flw.txs.get('inv-4')!.id),
      amountCents: 1999,
      method: { customerRef: GOOD_EMAIL, methodRef: GOOD_TOKEN },
    });
  });

  it('is pending while the customer has not paid, and has no saved card yet', async () => {
    await make().startCheckout({
      reference: 'inv-5',
      amountCents: 500,
      customerEmail: GOOD_EMAIL,
      returnUrl: 'https://x.test/',
    });
    const found = await make().lookupPayment('inv-5');
    expect(found.status).toBe('pending');
    expect(found.method).toBeUndefined();
  });

  it('does not match a payment in another currency to an invoice', async () => {
    await make().startCheckout({
      reference: 'inv-6',
      amountCents: 500,
      customerEmail: GOOD_EMAIL,
      returnUrl: 'https://x.test/',
    });
    flw.pay('inv-6');
    flw.txs.get('inv-6')!.currency = 'NGN';
    expect((await make().lookupPayment('inv-6')).amountCents).toBeNull();
  });
});

describe('flutterwave: webhooks', () => {
  const body = (over: Record<string, unknown>) =>
    JSON.stringify({
      event: 'charge.completed',
      data: { id: 5, tx_ref: 'inv-7', amount: 10, currency: 'USD', status: 'successful', ...over },
    });
  const parse = (rawBody: string, headers: Record<string, string> = { 'verif-hash': HASH }) =>
    make().parseWebhook({ rawBody, headers });

  it('gives each outcome an id built from the event, the payment and its status, so a repeat is recognised', () => {
    const [event] = parse(body({}));
    expect(event).toEqual({
      type: 'payment_succeeded',
      eventId: 'charge.completed:5:successful',
      reference: 'inv-7',
      providerPaymentId: '5',
      amountCents: 1000,
    });
  });

  it('reads a failed charge with the reason Flutterwave gave', () => {
    const [event] = parse(body({ status: 'failed', processor_response: 'Insufficient Funds' }));
    expect(event).toMatchObject({ type: 'payment_failed', reference: 'inv-7', reason: 'Insufficient Funds' });
  });

  it('ignores events it does not use, and payments in another currency', () => {
    expect(parse(JSON.stringify({ event: 'transfer.completed', data: {} }))).toEqual([]);
    expect(parse(body({ currency: 'NGN' }))).toEqual([]);
  });

  it('refuses every webhook when no secret hash is set, instead of accepting an empty one', () => {
    const provider = make({ webhookHash: '' });
    expect(() => provider.parseWebhook({ rawBody: body({}), headers: { 'verif-hash': '' } })).toThrow(
      InvalidSignatureError,
    );
    expect(() => provider.parseWebhook({ rawBody: body({}), headers: {} })).toThrow(InvalidSignatureError);
  });
});

describe('flutterwave: refunds and card updates', () => {
  it("refunds by Flutterwave's payment id, in dollars", async () => {
    const result = await make().refund({ providerPaymentId: '1001', amountCents: 1999, reference: 'refund-1' });
    expect(result).toEqual({ status: 'completed' });
    expect(flw.calls[0]).toMatchObject({ method: 'POST', path: '/transactions/1001/refund' });
    expect(flw.calls[0]!.body).toMatchObject({ amount: 19.99 });
  });

  it('reports a refund that Flutterwave refused as failed', async () => {
    vi.stubGlobal('fetch', async () => json({ status: 'error', message: 'No' }, 400));
    expect(await make().refund({ providerPaymentId: '1', amountCents: 100, reference: 'r' })).toEqual({
      status: 'failed',
    });
  });

  it('cannot save a new card without a payment, and says so in plain words', async () => {
    const start = make().startMethodUpdate({
      reference: 'upd-1',
      customerRef: GOOD_EMAIL,
      returnUrl: 'https://x.test/',
    });
    await expect(start).rejects.toBeInstanceOf(MethodUpdateUnsupportedError);
    await expect(start).rejects.toThrow(/new payment/i);
    expect(flw.calls).toHaveLength(0);
  });
});

describe('flutterwave: set up from the environment', () => {
  it('is not set up without a secret key, or without a webhook hash that would let payments be recorded', () => {
    expect(flutterwaveFromEnv({})).toBeUndefined();
    expect(flutterwaveFromEnv({ FLUTTER_WAVE_SECRET_KEY: SECRET })).toBeUndefined();
  });

  it('is set up from the key, the webhook hash and the merchant country', async () => {
    const provider = flutterwaveFromEnv({
      FLUTTER_WAVE_SECRET_KEY: SECRET,
      FLUTTER_WAVE_WEBHOOK_HASH: HASH,
      FLUTTER_WAVE_MERCHANT_COUNTRY: 'GH',
    });
    expect(provider?.name).toBe('flutterwave');
    await provider!.chargeSavedMethod({
      reference: 'inv-8',
      amountCents: 100,
      customerRef: GOOD_EMAIL,
      methodRef: GOOD_TOKEN,
    });
    expect(flw.calls[0]!.body).toMatchObject({ country: 'GH' });
  });
});
