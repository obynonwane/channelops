import { eq } from 'drizzle-orm';
import { orgs } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getEmergencyStop(db: Db, orgId: string) {
  return db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { emergencyStopActive: true, emergencyStopAt: true },
  });
}

export async function activateEmergencyStop(db: Db, orgId: string) {
  await db.update(orgs).set({ emergencyStopActive: true, emergencyStopAt: new Date() }).where(eq(orgs.id, orgId));
}

export async function deactivateEmergencyStop(db: Db, orgId: string) {
  await db.update(orgs).set({ emergencyStopActive: false }).where(eq(orgs.id, orgId));
}

export async function getOnboardingCompletedAt(db: Db, orgId: string) {
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { onboardingCompletedAt: true } });
  return org?.onboardingCompletedAt ?? null;
}

/** Sets the names and marks onboarding complete. Undefined when the organisation does not exist. */
export async function completeOrgSetup(db: Db, orgId: string, data: { name: string; displayName: string }) {
  const [updated] = await db
    .update(orgs)
    .set({ name: data.name, displayName: data.displayName, onboardingCompletedAt: new Date() })
    .where(eq(orgs.id, orgId))
    .returning({ id: orgs.id, name: orgs.name, displayName: orgs.displayName });
  return updated;
}

export async function getOrg(db: Db, orgId: string) {
  return db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
}

export async function updateArchiveSettings(
  db: Db,
  orgId: string,
  changes: Partial<
    Pick<typeof orgs.$inferInsert, 'archiveEnabled' | 'archiveRetentionYears' | 'archiveS3Bucket' | 'archiveS3Prefix'>
  >,
) {
  await db.update(orgs).set(changes).where(eq(orgs.id, orgId));
}

export async function setMfaRequired(db: Db, orgId: string, mfaRequired: boolean) {
  await db.update(orgs).set({ mfaRequired }).where(eq(orgs.id, orgId));
}

export async function setSsoOnly(db: Db, orgId: string, ssoOnly: boolean) {
  await db.update(orgs).set({ ssoOnly }).where(eq(orgs.id, orgId));
}
