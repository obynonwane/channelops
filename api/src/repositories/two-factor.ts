import { and, eq } from 'drizzle-orm';
import { baAccount, baSession, baTwoFactor, baUser, orgs } from '../db/index.js';
import type { Db } from '../db/index.js';

// Sign-in accounts, sessions and two-factor secrets belong to the authentication library and are global, not per organisation.

async function hasPasswordAccount(db: Db, userId: string): Promise<boolean> {
  const row = await db.query.baAccount.findFirst({
    where: and(eq(baAccount.userId, userId), eq(baAccount.providerId, 'credential')),
    columns: { id: true },
  });
  return row !== undefined;
}

async function hasTwoFactor(db: Db, userId: string): Promise<boolean> {
  const row = await db.query.baUser.findFirst({ where: eq(baUser.id, userId), columns: { twoFactorEnabled: true } });
  return row?.twoFactorEnabled === true;
}

/** A person who signs in with a password and has no two-factor yet. Google and company-provider sign-ins follow that provider's rules. */
export async function lacksOwnTwoFactor(db: Db, userId: string): Promise<boolean> {
  return (await hasPasswordAccount(db, userId)) && !(await hasTwoFactor(db, userId));
}

export async function mfaSetupRequired(db: Db, userId: string, orgId: string): Promise<boolean> {
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { mfaRequired: true } });
  return org?.mfaRequired === true && (await lacksOwnTwoFactor(db, userId));
}

export async function usesPasswordSignIn(db: Db, userId: string): Promise<boolean> {
  return hasPasswordAccount(db, userId);
}

export async function resetTwoFactorRows(db: Db, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(baTwoFactor).where(eq(baTwoFactor.userId, userId));
    await tx.update(baUser).set({ twoFactorEnabled: false }).where(eq(baUser.id, userId));
    await tx.delete(baSession).where(eq(baSession.userId, userId));
  });
}
