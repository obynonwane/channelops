import { and, eq } from 'drizzle-orm';
import { creditRates, deliveryLog, systemSettings, users, type createDb } from '../db/index.js';
import { phoneToCountryCode } from './phone-country.js';
import { refundCredits, spendCredits } from './credit-wallet.js';
import { holdForCredits } from './held-sends.js';
import { EmailLimitReached, holdForEmailLimit } from './email-limit.js';
import { aiRateClass, type AiTier } from './ai-models.js';

type Db = ReturnType<typeof createDb>;

const FALLBACK_COUNTRY = 'XX';
const FALLBACK_CATEGORY = 'default';

const LABELS: Record<string, string> = {
  email: 'email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  line: 'Line',
  viber: 'Viber',
};

export type Payable = { orgId: string; createdBy: string; payerUserId: string | null };
export type Charge = { orgId: string; userId: string; type: string; reference: string };

/** Raised when the payer's wallet cannot cover a message. The message is plain text for the delivery row. */
export class NotEnoughCredits extends Error {}

export type ChargeInput = {
  send: Payable;
  platform: string;
  externalId: string;
  /** True when the customer's own Twilio account sends the SMS, which costs no credits. */
  ownAccount?: boolean;
  category?: string | null;
  reference: string;
  /** The switch, when the caller has already read it, so one send reads it once. */
  enforced?: boolean;
};

async function rateFor(db: Db, type: string, country: string, category: string): Promise<number | null> {
  const candidates = [
    [country, category],
    [FALLBACK_COUNTRY, category],
    [country, FALLBACK_CATEGORY],
    [FALLBACK_COUNTRY, FALLBACK_CATEGORY],
  ] as const;
  for (const [c, cat] of candidates) {
    const row = await db.query.creditRates.findFirst({
      where: and(eq(creditRates.creditType, type), eq(creditRates.country, c), eq(creditRates.category, cat)),
      columns: { creditsPerSend: true },
    });
    if (row) return row.creditsPerSend;
  }
  return null;
}

/** The price of one AI call, or null when staff have not set one. */
export function aiPrice(db: Db, tier: AiTier): Promise<number | null> {
  return rateFor(db, 'ai', FALLBACK_COUNTRY, aiRateClass(tier));
}

function categoryOf(platform: string, given: string | null | undefined): string {
  if (platform === 'whatsapp') return given ?? 'marketing';
  if (platform === 'viber') return given ?? 'promotional';
  return FALLBACK_CATEGORY;
}

/** True once staff have switched credits on. A failed read throws, so the job retries instead of sending for free. */
export async function creditsEnforced(db: Db): Promise<boolean> {
  const row = await db.query.systemSettings.findFirst({
    where: eq(systemSettings.key, 'credits_enforced'),
    columns: { value: true },
  });
  return row?.value === 'true';
}

async function priceOf(db: Db, input: ChargeInput): Promise<number> {
  const type = input.platform;
  const country = type === 'email' || type === 'line' ? FALLBACK_COUNTRY : phoneToCountryCode(input.externalId);
  const amount = await rateFor(db, type, country, categoryOf(type, input.category));
  if (amount === null) throw new Error(`No credit price is set for ${LABELS[type]} sends. Ask ChannelOps support.`);
  return amount;
}

/**
 * Takes one message's credits from the payer's wallet before the provider is called. Returns null when nothing is
 * charged: credits are not switched on, the platform is free, or the SMS uses the customer's own account.
 * Throws NotEnoughCredits when the wallet cannot cover it.
 */
export async function chargeMessage(db: Db, input: ChargeInput): Promise<Charge | null> {
  const type = input.platform;
  if (!(type in LABELS) || (type === 'sms' && input.ownAccount)) return null;
  if (!(input.enforced ?? (await creditsEnforced(db)))) return null;

  const amount = await priceOf(db, input);
  const userId = input.send.payerUserId ?? input.send.createdBy;
  const charge: Charge = { orgId: input.send.orgId, userId, type, reference: input.reference };
  const result = await spendCredits(db, { ...charge, amount });
  if (result.ok) return charge;

  const payer = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } });
  throw new NotEnoughCredits(
    `Not enough ${LABELS[type]} credits: this message needs ${amount} and ${payer?.name ?? 'the person paying'} has ${result.balance} (short by ${result.shortBy}). Ask an Org Owner or Org Admin to add credits.`,
  );
}

/** Gives a message's credits back after the provider failed. Does nothing when nothing was charged. */
export async function refundMessage(db: Db, charge: Charge | null): Promise<void> {
  if (charge) await refundCredits(db, charge);
}

/** Who to tell when a scheduled send is held for lack of credits. Undefined for a send that was not scheduled and for a test send, which is never held. */
export function holdIfScheduled(
  announcement: { orgId: string; sendAt: Date | null; payerUserId: string | null; createdBy: string | null },
  env: string,
): { orgId: string; payerUserId: string | null } | undefined {
  if (!announcement.sendAt || env !== 'live') return undefined;
  return { orgId: announcement.orgId, payerUserId: announcement.payerUserId ?? announcement.createdBy };
}

/**
 * After a send failed: gives the credits back, and when the cause was a short wallet records why on the delivery row.
 * A scheduled send (`hold` given) is held until credits arrive; any other is failed. Returns true when it was a short
 * wallet, which a retry cannot fix.
 */
export async function settleFailedSend(
  db: Db,
  charge: Charge | null,
  err: unknown,
  row: { announcementId: string; channelId: string; hold?: { orgId: string; payerUserId: string | null } | undefined },
): Promise<boolean> {
  await refundMessage(db, charge);
  if (err instanceof EmailLimitReached) {
    await holdForEmailLimit(db, row);
    return true;
  }
  if (!(err instanceof NotEnoughCredits)) return false;
  if (row.hold) {
    await holdForCredits(db, {
      ...row.hold,
      announcementId: row.announcementId,
      channelId: row.channelId,
      reason: err.message,
    });
    return true;
  }
  await db
    .update(deliveryLog)
    .set({ status: 'failed', error: err.message })
    .where(and(eq(deliveryLog.announcementId, row.announcementId), eq(deliveryLog.channelId, row.channelId)));
  return true;
}
