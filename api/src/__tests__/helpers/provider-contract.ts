import { describe, expect, it } from 'vitest';
import {
  InvalidSignatureError,
  MethodUpdateUnsupportedError,
  type PaymentEvent,
  type PaymentProvider,
} from '../../services/payments/provider.js';

export type ContractTarget = {
  provider: PaymentProvider;
  /** A customer with a saved payment method. */
  savedMethod: () => { customerRef: string; methodRef: string };
  /** Make the next charge fail for this reason. */
  failNextCharge: (reason: string) => void;
  /** A webhook body and headers the provider would send, correctly signed. */
  signed: (events: PaymentEvent[]) => { rawBody: string; headers: Record<string, string> };
  /** Headers that do not carry a valid signature for this body. */
  unsigned: (rawBody: string) => Record<string, string>;
  /** False when the provider authenticates with a shared secret that does not cover the body. Default true. */
  bodyIsSigned?: boolean;
  /** `unsupported` when the provider cannot save a new card without a payment. Default `supported`. */
  methodUpdate?: 'supported' | 'unsupported';
  /** `own` when the provider builds its event ids itself instead of echoing ours. Default `echoed`. */
  eventIds?: 'echoed' | 'own';
};

const withoutEventId = (events: PaymentEvent[]) => events.map(({ eventId: _eventId, ...rest }) => rest);

/** The tests every payment adapter must pass. Run it against the fake provider and against each real adapter with its HTTP mocked. */
export function runProviderContract(label: string, make: () => ContractTarget): void {
  describe(`payment provider contract: ${label}`, () => {
    it('starts a checkout and returns a page to send the customer to', async () => {
      const { provider } = make();
      const { url } = await provider.startCheckout({
        reference: 'inv-1',
        amountCents: 1500,
        customerEmail: 'a@example.com',
        returnUrl: 'https://app.example.com/billing',
      });
      expect(url).toMatch(/^https:\/\//);
    });

    it('charges a saved payment method and confirms it by our reference', async () => {
      const target = make();
      const { customerRef, methodRef } = target.savedMethod();
      const charge = await target.provider.chargeSavedMethod({
        reference: 'inv-2',
        amountCents: 2500,
        customerRef,
        methodRef,
      });
      expect(charge.status).toBe('succeeded');
      expect(charge.providerPaymentId).toBeTruthy();
      const found = await target.provider.lookupPayment('inv-2');
      expect(found).toMatchObject({
        status: 'succeeded',
        amountCents: 2500,
        providerPaymentId: charge.providerPaymentId,
      });
    });

    it('reports a failed charge with a reason and no payment id', async () => {
      const target = make();
      const { customerRef, methodRef } = target.savedMethod();
      target.failNextCharge('Card declined');
      const charge = await target.provider.chargeSavedMethod({
        reference: 'inv-3',
        amountCents: 900,
        customerRef,
        methodRef,
      });
      expect(charge).toMatchObject({ status: 'failed', providerPaymentId: null, reason: 'Card declined' });
      expect((await target.provider.lookupPayment('inv-3')).status).toBe('failed');
    });

    it('does not know a reference it was never given', async () => {
      expect((await make().provider.lookupPayment('never-seen')).status).toBe('unknown');
    });

    it('starts a payment method update, or says in plain words that it cannot', async () => {
      const target = make();
      const { customerRef } = target.savedMethod();
      const start = target.provider.startMethodUpdate({
        reference: 'upd-1',
        customerRef,
        returnUrl: 'https://app.example.com/billing',
      });
      if (target.methodUpdate === 'unsupported') {
        await expect(start).rejects.toBeInstanceOf(MethodUpdateUnsupportedError);
        return;
      }
      expect((await start).url).toMatch(/^https:\/\//);
    });

    it('refunds a payment it took', async () => {
      const target = make();
      const { customerRef, methodRef } = target.savedMethod();
      const charge = await target.provider.chargeSavedMethod({
        reference: 'inv-4',
        amountCents: 700,
        customerRef,
        methodRef,
      });
      const refund = await target.provider.refund({
        providerPaymentId: charge.providerPaymentId ?? '',
        amountCents: 700,
        reference: 'refund-4',
      });
      expect(['completed', 'pending']).toContain(refund.status);
    });

    it('turns a correctly signed webhook into our own events', () => {
      const target = make();
      const events: PaymentEvent[] = [
        { type: 'payment_succeeded', eventId: 'e1', reference: 'inv-5', providerPaymentId: 'p1', amountCents: 1000 },
      ];
      const { rawBody, headers } = target.signed(events);
      const parsed = target.provider.parseWebhook({ rawBody, headers });
      if (target.eventIds === 'own') {
        expect(withoutEventId(parsed)).toEqual(withoutEventId(events));
        expect(parsed.every((e) => e.eventId.length > 0)).toBe(true);
        expect(target.provider.parseWebhook({ rawBody, headers })).toEqual(parsed);
      } else {
        expect(parsed).toEqual(events);
      }
    });

    it('refuses a webhook whose signature is wrong or missing', () => {
      const target = make();
      const { rawBody } = target.signed([]);
      expect(() => target.provider.parseWebhook({ rawBody, headers: target.unsigned(rawBody) })).toThrow(
        InvalidSignatureError,
      );
      expect(() => target.provider.parseWebhook({ rawBody, headers: {} })).toThrow(InvalidSignatureError);
    });

    it('refuses a webhook whose body was changed after it was signed', () => {
      const target = make();
      if (target.bodyIsSigned === false) return;
      const { rawBody, headers } = target.signed([
        { type: 'payment_failed', eventId: 'e2', reference: 'inv-6', reason: 'declined' },
      ]);
      expect(() => target.provider.parseWebhook({ rawBody: rawBody.replace('declined', 'accepted'), headers })).toThrow(
        InvalidSignatureError,
      );
    });
  });
}
