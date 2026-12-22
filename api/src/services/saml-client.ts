import { SAML, type ValidateInResponseTo } from '@node-saml/node-saml';
import type { Db } from '../db/index.js';
import type { SsoConfigRow } from '../repositories/sso-configs.js';
import { DbCacheProvider } from './saml-cache-provider.js';
import { savedCertificates } from './saml-certificates.js';

export const SAML_REQUEST_LIFETIME_MS = 10 * 60 * 1000;

const BASE_URL = () => process.env['BETTER_AUTH_URL'] ?? 'http://localhost:3001';

export function samlReplyUrl(orgId: string): string {
  return `${BASE_URL()}/api/auth/saml/callback/${orgId}`;
}

export function samlIdentifier(orgId: string): string {
  return `${BASE_URL()}/api/auth/saml/metadata/${orgId}`;
}

/**
 * The sign-in client for one organisation. A reply is accepted only for a request made in the last 10 minutes and only
 * once, and an assertion already accepted is refused. The assertion must be signed; signing the whole reply is not
 * required, as some providers sign only the assertion.
 */
export function createSamlClient(db: Db, orgId: string, config: SsoConfigRow): SAML {
  return new SAML({
    callbackUrl: samlReplyUrl(orgId),
    entryPoint: config.idpSsoUrl ?? '',
    issuer: samlIdentifier(orgId),
    idpCert: savedCertificates(config.idpCertificate),
    wantAssertionsSigned: true,
    wantAuthnResponseSigned: false,
    signatureAlgorithm: 'sha256',
    validateInResponseTo: 'always' as ValidateInResponseTo,
    rejectReplayedAssertions: true,
    requestIdExpirationPeriodMs: SAML_REQUEST_LIFETIME_MS,
    cacheProvider: new DbCacheProvider(db, orgId, SAML_REQUEST_LIFETIME_MS),
  });
}
