import { and, eq } from 'drizzle-orm';
import { creditPacks, creditRates, creditTypes, orgCreditOverrides, systemSettings } from '../../db/index.js';
import type { Tx } from '../credit-wallets.js';
import type { CreditType } from '../../lib/credit-types.js';

// Staff writes to the credit settings. Only admin-authenticated routes reach these through services/staff-settings.

export async function writeSettingValues(tx: Tx, values: Record<string, string>, updatedBy: string) {
  for (const [key, value] of Object.entries(values)) {
    await tx.update(systemSettings).set({ value, updatedBy, updatedAt: new Date() }).where(eq(systemSettings.key, key));
  }
}

export async function setAllowancePerSeat(tx: Tx, creditType: CreditType, allowance: number) {
  await tx
    .update(creditTypes)
    .set({ allowancePerSeatMonthly: allowance, updatedAt: new Date() })
    .where(eq(creditTypes.creditType, creditType));
}

export async function upsertRate(tx: Tx, rate: typeof creditRates.$inferInsert) {
  await tx
    .insert(creditRates)
    .values(rate)
    .onConflictDoUpdate({
      target: [creditRates.creditType, creditRates.country, creditRates.category],
      set: { creditsPerSend: rate.creditsPerSend, updatedAt: new Date() },
    });
}

export async function deleteRate(tx: Tx, key: { creditType: CreditType; country: string; category: string }) {
  return tx
    .delete(creditRates)
    .where(
      and(
        eq(creditRates.creditType, key.creditType),
        eq(creditRates.country, key.country),
        eq(creditRates.category, key.category),
      ),
    )
    .returning();
}

export async function insertPack(tx: Tx, pack: typeof creditPacks.$inferInsert) {
  const [row] = await tx.insert(creditPacks).values(pack).returning();
  return row!;
}

export async function findPack(tx: Tx, id: string) {
  const [row] = await tx.select().from(creditPacks).where(eq(creditPacks.id, id)).limit(1);
  return row;
}

export async function updatePack(tx: Tx, id: string, values: Partial<typeof creditPacks.$inferInsert>) {
  const [row] = await tx
    .update(creditPacks)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(creditPacks.id, id))
    .returning();
  return row;
}

export async function upsertOverride(tx: Tx, override: typeof orgCreditOverrides.$inferInsert) {
  await tx
    .insert(orgCreditOverrides)
    .values(override)
    .onConflictDoUpdate({
      target: [orgCreditOverrides.orgId, orgCreditOverrides.creditType],
      set: {
        allowancePerSeat: override.allowancePerSeat,
        reason: override.reason,
        expiresAt: override.expiresAt,
        setBy: override.setBy,
        createdAt: new Date(),
      },
    });
}
