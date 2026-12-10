import { eq, and } from 'drizzle-orm';
import { viberCreditAccounts, viberCreditTransactions, viberCountryRates, type Db } from '../db/index.js';
import { phoneToCountryCode } from './wa-credits.js';
import type { ViberCategory } from './viber-classifier.js';

export { phoneToCountryCode };

async function getViberRate(db: Db, countryCode: string, category: ViberCategory): Promise<number> {
  const row = await db.query.viberCountryRates.findFirst({
    where: and(eq(viberCountryRates.countryCode, countryCode), eq(viberCountryRates.category, category)),
    columns: { credits: true },
  });
  if (row) return row.credits;

  // Fall back to XX default
  const fallback = await db.query.viberCountryRates.findFirst({
    where: and(eq(viberCountryRates.countryCode, 'XX'), eq(viberCountryRates.category, category)),
    columns: { credits: true },
  });
  return fallback?.credits ?? 6;
}

export async function estimateViberCost(
  db: Db,
  channels: { externalId: string | null }[],
  category: ViberCategory,
): Promise<number> {
  let total = 0;
  for (const ch of channels) {
    const countryCode = ch.externalId ? phoneToCountryCode(ch.externalId) : 'XX';
    total += await getViberRate(db, countryCode, category);
  }
  return total;
}
