import { and, eq } from 'drizzle-orm';
import { ssoConfigs } from '../db/index.js';
import type { Db } from '../db/index.js';

export type SsoConfigRow = typeof ssoConfigs.$inferSelect;

export type SsoConfigValues = {
  idpMetadataUrl: string | undefined;
  idpMetadataXml: string | undefined;
  idpEntityId: string | undefined;
  idpSsoUrl: string | undefined;
  idpCertificate: string | undefined;
  emailDomain: string | undefined;
};

export async function getSsoConfig(db: Db, orgId: string) {
  return db.query.ssoConfigs.findFirst({ where: eq(ssoConfigs.orgId, orgId) });
}

/** Refuses a domain another organisation has verified; releases one that was only claimed, as a claim without proof carries no right to it. */
async function takeDomain(db: Db, orgId: string, domain: string) {
  const holder = await db.query.ssoConfigs.findFirst({ where: eq(ssoConfigs.emailDomain, domain) });
  if (!holder || holder.orgId === orgId) return;
  if (holder.emailDomainVerified) throw new Error('That email domain is already verified by another organisation.');
  await db.update(ssoConfigs).set({ emailDomain: null }).where(eq(ssoConfigs.orgId, holder.orgId));
}

/**
 * Creates the organisation's SAML config, or updates it (keeping the email domain when none is given). A new or changed
 * domain starts unverified. `claimDb` is the connection that sees other organisations' claims on a domain.
 */
export async function saveSsoConfig(db: Db, orgId: string, values: SsoConfigValues, claimDb: Db = db) {
  const existing = await getSsoConfig(db, orgId);
  if (!existing) {
    if (values.emailDomain) await takeDomain(claimDb, orgId, values.emailDomain);
    await db.insert(ssoConfigs).values({ orgId, ...values });
    return;
  }
  const emailDomain = values.emailDomain ?? existing.emailDomain;
  const domainChanged = emailDomain !== existing.emailDomain;
  if (emailDomain && domainChanged) await takeDomain(claimDb, orgId, emailDomain);
  await db
    .update(ssoConfigs)
    .set({
      ...values,
      emailDomain,
      ...(domainChanged && { emailDomainVerified: false }),
      ssoTestedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(ssoConfigs.orgId, orgId));
}

/** Records that a test sign-in through the provider passed. */
export async function markSsoTested(db: Db, orgId: string) {
  await db.update(ssoConfigs).set({ ssoTestedAt: new Date() }).where(eq(ssoConfigs.orgId, orgId));
}

/** Replaces the saved signing certificates (one PEM block after another). */
export async function saveIdpCertificates(db: Db, orgId: string, certificates: string) {
  await db
    .update(ssoConfigs)
    .set({ idpCertificate: certificates, updatedAt: new Date() })
    .where(eq(ssoConfigs.orgId, orgId));
}

/** Marks the organisation's claimed domain as proven. */
export async function markSsoEmailDomainVerified(db: Db, orgId: string) {
  await db
    .update(ssoConfigs)
    .set({ emailDomainVerified: true, updatedAt: new Date() })
    .where(eq(ssoConfigs.orgId, orgId));
}

export async function deleteSsoConfig(db: Db, orgId: string) {
  await db.delete(ssoConfigs).where(eq(ssoConfigs.orgId, orgId));
}

/** Cross-organisation: sign-in has no organisation yet, so SSO is found from the email's domain, if its owner proved it. */
export async function findSsoConfigByEmailDomainAcrossOrgs(db: Db, domain: string) {
  return db.query.ssoConfigs.findFirst({
    where: and(eq(ssoConfigs.emailDomain, domain), eq(ssoConfigs.emailDomainVerified, true)),
  });
}
