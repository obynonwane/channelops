import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.js';
import { findActivePack } from '../repositories/credit-purchases.js';
import { isActiveMember } from '../repositories/seats.js';
import { BillingError } from './billing-error.js';
import { savePackInvoice } from './billing-account.js';
import { openInvoicePage } from './billing.js';
import { ACTIVE_PROVIDER_KEY, isProviderEnabled } from './payment-providers.js';
import { getProvider } from './payments/registry.js';
import { readSettingValues } from '../repositories/credit-settings.js';

type Buy = {
  orgId: string;
  packId: string;
  toUserId: string | null;
  boughtBy: string;
  email: string;
  returnUrl: string;
};

/** Opens the provider's page for a pack. The credits are added when the payment is confirmed, not before. */
export async function startPackPurchase(db: Db, input: Buy): Promise<{ url: string }> {
  const pack = await findActivePack(db, input.packId);
  if (!pack) throw new BillingError('That pack is not for sale.', 404);
  if (input.toUserId && !(await isActiveMember(db, input.orgId, input.toUserId))) {
    throw new BillingError('Choose someone in your team, or the shared credits.', 404);
  }
  const name = (await readSettingValues(db, [ACTIVE_PROVIDER_KEY]))[ACTIVE_PROVIDER_KEY] ?? '';
  if (!name || !(await isProviderEnabled(db, name))) {
    throw new BillingError('Payments are not available right now. Ask ChannelOps support.');
  }
  const provider = getProvider(name);
  const now = new Date();
  const invoice = await savePackInvoice(
    db,
    {
      orgId: input.orgId,
      provider: provider.name,
      reference: `inv_${randomUUID()}`,
      kind: 'pack',
      interval: 'once',
      seats: 1,
      unitPriceCents: pack.priceCents,
      amountCents: pack.priceCents,
      periodStart: now,
      periodEnd: now,
    },
    {
      packId: pack.id,
      creditType: pack.creditType,
      credits: pack.credits,
      userId: input.toUserId,
      boughtBy: input.boughtBy,
      toReserve: input.toUserId === null,
    },
  );
  return openInvoicePage(db, { provider, invoice, email: input.email, returnUrl: input.returnUrl });
}
