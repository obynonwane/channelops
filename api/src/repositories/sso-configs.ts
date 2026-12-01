import { eq } from 'drizzle-orm';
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

/** Creates the organisation's SAML config, or updates it (keeping the email domain when none is given). */
export async function saveSsoConfig(db: Db, orgId: string, values: SsoConfigValues) {
  const existing = await getSsoConfig(db, orgId);
  if (existing) {
    await db
      .update(ssoConfigs)
      .set({ ...values, emailDomain: values.emailDomain ?? existing.emailDomain, updatedAt: new Date() })
      .where(eq(ssoConfigs.orgId, orgId));
  } else {
    await db.insert(ssoConfigs).values({ orgId, ...values });
  }
}

export async function deleteSsoConfig(db: Db, orgId: string) {
  await db.delete(ssoConfigs).where(eq(ssoConfigs.orgId, orgId));
}

/** Cross-organisation: sign-in has no organisation yet, so SSO is found from the email's domain. */
export async function findSsoConfigByEmailDomainAcrossOrgs(db: Db, domain: string) {
  return db.query.ssoConfigs.findFirst({ where: eq(ssoConfigs.emailDomain, domain) });
}
