import { eq, and } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { platformConnections, smsCreditAccounts, variants } from '../db/schema.js';
import { checkWaCredits, type WaCategory } from './wa-credits.js';
import { checkViberCredits } from './viber-credits.js';
import type { ViberCategory } from './viber-classifier.js';
import { checkLineCredits } from './line-credits.js';
import { checkEmailQuota, recordEmailSends } from './email-quota.js';

type LiveChannel = { id: string; platform: string; platformConnectionId: string; externalId: string };

/** The per-type balance checks that apply until staff switch credits on (the wallet check replaces them). */
async function usesOwnAccount(db: Db, connectionId: string): Promise<boolean> {
  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, connectionId),
    columns: { meta: true },
  });
  return Boolean((conn?.meta as Record<string, unknown> | null)?.['accountSid']);
}

async function checkSms(db: Db, orgId: string, channels: LiveChannel[]): Promise<void> {
  let creditsNeeded = 0;
  for (const ch of channels) {
    if (!(await usesOwnAccount(db, ch.platformConnectionId))) creditsNeeded++;
  }
  if (creditsNeeded === 0) return;
  const acct = await db.query.smsCreditAccounts.findFirst({
    where: eq(smsCreditAccounts.orgId, orgId),
    columns: { balance: true },
  });
  const balance = acct?.balance ?? 0;
  if (balance < creditsNeeded) {
    const s = creditsNeeded !== 1 ? 's' : '';
    throw new Error(
      `Insufficient SMS credits. You need ${creditsNeeded} credit${s} to reach all ${creditsNeeded} SMS contact${s}, but your balance is ${balance}. Top up in Settings → SMS Credits.`,
    );
  }
}

async function variantOf(db: Db, id: string, platform: string) {
  return db.query.variants.findFirst({
    where: and(eq(variants.announcementId, id), eq(variants.platform, platform)),
    columns: { waCategory: true, viberCategory: true },
  });
}

/** The per-type balance checks that apply until staff switch credits on (the wallet check replaces them). */
export async function runLegacySendChecks(
  db: Db,
  id: string,
  orgId: string,
  liveChannels: LiveChannel[],
): Promise<void> {
  const on = (platform: string) => liveChannels.filter((ch) => ch.platform === platform);
  if (on('sms').length > 0) await checkSms(db, orgId, on('sms'));
  if (on('whatsapp').length > 0) {
    const variant = await variantOf(db, id, 'whatsapp');
    await checkWaCredits(db, orgId, on('whatsapp'), (variant?.waCategory ?? 'marketing') as WaCategory);
  }
  if (on('viber').length > 0) {
    const variant = await variantOf(db, id, 'viber');
    await checkViberCredits(db, orgId, on('viber'), (variant?.viberCategory ?? 'promotional') as ViberCategory);
  }
  if (on('line').length > 0) await checkLineCredits(db, orgId, on('line').length);
  if (on('email').length > 0) await checkEmailQuota(db, orgId, on('email').length);
}

/** Counts email sends against the monthly quota, as before the wallet. */
export function recordLegacyEmailSends(db: Db, orgId: string, liveChannels: LiveChannel[]): void {
  const count = liveChannels.filter((ch) => ch.platform === 'email').length;
  if (count > 0) recordEmailSends(db, orgId, count).catch(() => void 0);
}
