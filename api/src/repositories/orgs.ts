import { eq, sql } from 'drizzle-orm';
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

export async function updateOrgBranding(
  db: Db,
  orgId: string,
  updates: Record<string, string | boolean | Date | null>,
) {
  const [updated] = await db.update(orgs).set(updates).where(eq(orgs.id, orgId)).returning({
    displayName: orgs.displayName,
    logoUrl: orgs.logoUrl,
    emailFromName: orgs.emailFromName,
    emailDomain: orgs.emailDomain,
    emailDomainVerified: orgs.emailDomainVerified,
    customDomain: orgs.customDomain,
  });
  return updated;
}

/** Records a newly registered sending domain, not yet verified. */
export async function registerOrgEmailDomain(db: Db, orgId: string, domain: string, resendDomainId: string) {
  await db
    .update(orgs)
    .set({ emailDomain: domain, emailDomainVerified: false, emailDomainResendId: resendDomainId })
    .where(eq(orgs.id, orgId));
}

export async function setOrgEmailDomainVerified(db: Db, orgId: string, verified: boolean) {
  await db.update(orgs).set({ emailDomainVerified: verified }).where(eq(orgs.id, orgId));
}

export async function clearOrgEmailDomain(db: Db, orgId: string) {
  await db
    .update(orgs)
    .set({ emailDomain: null, emailDomainVerified: false, emailDomainResendId: null })
    .where(eq(orgs.id, orgId));
}

export async function markOrgCustomDomainVerified(db: Db, orgId: string) {
  await db
    .update(orgs)
    .set({ customDomainVerified: true, customDomainVerifiedAt: new Date() })
    .where(eq(orgs.id, orgId));
}

export async function clearOrgCustomDomain(db: Db, orgId: string) {
  await db
    .update(orgs)
    .set({ customDomain: null, customDomainVerified: false, customDomainVerifiedAt: null })
    .where(eq(orgs.id, orgId));
}

/** The organisation row, read with a plain select. */
export async function selectOrgRow(db: Db, orgId: string) {
  const [org] = await db.select().from(orgs).where(eq(orgs.id, orgId)).limit(1);
  return org;
}

/** Cross-organisation: the organisation that has set this custom domain, and whether it proved ownership by DNS (compared without regard to case). */
export async function findOrgByCustomDomainAcrossOrgs(db: Db, domain: string) {
  return db.query.orgs.findFirst({
    where: sql`lower(${orgs.customDomain}) = ${domain.toLowerCase()}`,
    columns: { id: true, customDomainVerified: true },
  });
}

export async function getReadOnlyAt(db: Db, orgId: string): Promise<Date | null> {
  const row = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { readOnlyAt: true } });
  return row?.readOnlyAt ?? null;
}
