import { and, eq, inArray } from 'drizzle-orm';
import { creditPacks, creditRates, creditTypes, orgCreditOverrides, systemSettings } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';
import type { CreditType } from '../lib/credit-types.js';

// The settings are global and set by staff. Only the per-org override is tenant data, so it takes orgId.

export async function readSettingValues(db: Db | Tx, keys: string[]): Promise<Record<string, string>> {
  const rows = await db.select().from(systemSettings).where(inArray(systemSettings.key, keys));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function listCreditTypes(db: Db) {
  return db.select().from(creditTypes);
}

export async function listCreditRates(db: Db) {
  return db.select().from(creditRates);
}

export async function listCreditPacks(db: Db, options: { activeOnly: boolean }) {
  const query = db.select().from(creditPacks).$dynamic();
  return options.activeOnly ? query.where(eq(creditPacks.active, true)) : query;
}

export async function findCreditRate(db: Db, key: { creditType: CreditType; country: string; category: string }) {
  const [row] = await db
    .select()
    .from(creditRates)
    .where(
      and(
        eq(creditRates.creditType, key.creditType),
        eq(creditRates.country, key.country),
        eq(creditRates.category, key.category),
      ),
    )
    .limit(1);
  return row;
}

export async function findCreditOverride(db: Db, key: { orgId: string; creditType: CreditType }) {
  const [row] = await db
    .select()
    .from(orgCreditOverrides)
    .where(and(eq(orgCreditOverrides.orgId, key.orgId), eq(orgCreditOverrides.creditType, key.creditType)))
    .limit(1);
  return row;
}
