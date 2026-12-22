import type { Profile } from '@node-saml/node-saml';
import type { Db } from '../db/index.js';
import type { SsoConfigRow } from '../repositories/sso-configs.js';
import { refreshCertificates } from './saml-certificate-refresh.js';
import { createSamlClient } from './saml-client.js';

const SIGNATURE_FAILURE = /signature/i;

/** Validates a reply. If the signature fails and the provider's metadata address is saved, reads its certificates once more and tries again. */
export async function validateReply(
  db: Db,
  orgId: string,
  config: SsoConfigRow,
  samlResponse: string,
): Promise<Profile | null> {
  try {
    return (await createSamlClient(db, orgId, config).validatePostResponseAsync({ SAMLResponse: samlResponse }))
      .profile;
  } catch (err) {
    if (!(err instanceof Error) || !SIGNATURE_FAILURE.test(err.message)) throw err;
    const refreshed = await refreshCertificates(db, orgId, config);
    if (!refreshed) throw err;
    return (await createSamlClient(db, orgId, refreshed).validatePostResponseAsync({ SAMLResponse: samlResponse }))
      .profile;
  }
}

/** Whether a person at this email address belongs to the company's verified sign-in domain. */
export function isCompanyEmail(config: SsoConfigRow, email: string | undefined): boolean {
  const domain = email?.split('@').pop()?.toLowerCase();
  return !!email && config.emailDomainVerified && !!config.emailDomain && domain === config.emailDomain;
}
