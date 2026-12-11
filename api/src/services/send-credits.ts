import type { Db } from '../db/index.js';
import { CREDIT_TYPES, type CreditType } from '../lib/credit-types.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import { getPlatformConnectionsByOrg } from '../repositories/platform-connections.js';
import { getVariants } from '../repositories/announcements.js';
import { getUserById } from '../repositories/users.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { getWallet } from './credits.js';
import { FALLBACK_CATEGORY, FALLBACK_COUNTRY, getRate } from './pricing.js';
import { phoneToCountryCode } from './phone-country.js';

const TYPE_LABELS: Record<CreditType, string> = {
  email: 'email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  line: 'Line',
  viber: 'Viber',
  ai: 'AI',
};

type SendChannel = { id: string; platform: string; externalId: string; platformConnectionId: string };
type SendRow = { id: string; orgId: string; createdBy: string; payerUserId: string | null };

/** True once staff have switched credits on. Until then no send checks or spends credits. */
export async function creditsEnforced(db: Db): Promise<boolean> {
  const values = await readSettingValues(db, ['credits_enforced']);
  return values['credits_enforced'] === 'true';
}

/** The person whose wallet pays: the payer on the row, or the creator when no payer was stored. */
export function payerOf(row: { createdBy: string; payerUserId: string | null }): string {
  return row.payerUserId ?? row.createdBy;
}

async function ownTwilioConnections(db: Db, orgId: string): Promise<Set<string>> {
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'sms');
  const own = connections.filter((c) => (c.meta as Record<string, unknown> | null)?.['accountSid']);
  return new Set(own.map((c) => c.id));
}

type Variant = { platform: string; waCategory: string | null; viberCategory: string | null };

const CATEGORY_OF: Partial<Record<CreditType, (v: Variant | undefined) => string>> = {
  whatsapp: (v) => v?.waCategory ?? 'marketing',
  viber: (v) => v?.viberCategory ?? 'promotional',
};

function creditTypeOf(platform: string): CreditType | null {
  const type = (CREDIT_TYPES as readonly string[]).includes(platform) ? (platform as CreditType) : null;
  return type === 'ai' ? null : type;
}

function countryOf(type: CreditType, channel: SendChannel): string {
  return type === 'email' || type === 'line' ? FALLBACK_COUNTRY : phoneToCountryCode(channel.externalId);
}

async function rateFor(
  db: Db,
  channel: SendChannel,
  type: CreditType,
  variant: Variant | undefined,
  rates: Map<string, number | null>,
) {
  const category = CATEGORY_OF[type]?.(variant) ?? FALLBACK_CATEGORY;
  const country = countryOf(type, channel);
  const key = `${type}|${country}|${category}`;
  if (!rates.has(key)) rates.set(key, await getRate(db, { creditType: type, country, category }));
  const rate = rates.get(key) ?? null;
  if (rate === null) throw new Error(`No credit price is set for ${TYPE_LABELS[type]} sends. Ask ChannelOps support.`);
  return rate;
}

/** Credits the channels cost, by type. A channel that uses the customer's own Twilio account is free. */
export async function quoteSend(db: Db, send: SendRow, channels: SendChannel[]): Promise<Map<CreditType, number>> {
  const totals = new Map<CreditType, number>();
  const rates = new Map<string, number | null>();
  const sendVariants = await getVariants(db, send.id);
  const own = channels.some((c) => c.platform === 'sms') ? await ownTwilioConnections(db, send.orgId) : new Set();
  for (const channel of channels) {
    const type = creditTypeOf(channel.platform);
    if (!type || (type === 'sms' && own.has(channel.platformConnectionId))) continue;
    const variant = sendVariants.find((v) => v.platform === channel.platform);
    totals.set(type, (totals.get(type) ?? 0) + (await rateFor(db, channel, type, variant, rates)));
  }
  return totals;
}

export async function notEnoughMessage(
  db: Db | Tx,
  short: { type: CreditType; needed: number; have: number; payerId: string },
): Promise<string> {
  const payer = await getUserById(db, short.payerId);
  return `Not enough ${TYPE_LABELS[short.type]} credits: this send needs ${short.needed} and ${payer?.name ?? 'the person paying'} has ${short.have} (short by ${short.needed - short.have}). Ask an Org Owner or Org Admin to add credits.`;
}

/**
 * Refuses a send the payer's wallet cannot cover, naming the type, the credits short and the payer.
 * Spends nothing: each message is paid for when it is sent. Types in `skip` are checked elsewhere.
 */
export async function assertPayerCanCover(
  db: Db,
  send: SendRow,
  channels: SendChannel[],
  skip: ReadonlySet<CreditType> = new Set(),
): Promise<void> {
  const needs = await quoteSend(db, send, channels);
  const payerId = payerOf(send);
  for (const [type, needed] of needs) {
    if (skip.has(type)) continue;
    const wallet = await getWallet(db, send.orgId, payerId, type);
    const have = wallet.allowance + wallet.topup;
    if (have >= needed) continue;
    throw new Error(await notEnoughMessage(db, { type, needed, have, payerId }));
  }
}
