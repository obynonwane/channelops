import { runProviderContract } from './helpers/provider-contract.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';

runProviderContract('fake', () => {
  const provider = new FakePaymentProvider();
  return {
    provider,
    savedMethod: () => ({ customerRef: 'cus_1', methodRef: 'mth_1' }),
    failNextCharge: (reason) => {
      provider.nextChargeFails = reason;
    },
    signed: (events) => provider.signed(events),
    unsigned: () => ({ 'x-fake-signature': 'deadbeef' }),
  };
});
