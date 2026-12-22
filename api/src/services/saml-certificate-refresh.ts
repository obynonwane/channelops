import type { Db } from '../db/index.js';
import { fetchPublicHttpsText } from '../lib/safe-fetch.js';
import { getSsoConfig, saveIdpCertificates, type SsoConfigRow } from '../repositories/sso-configs.js';
import { joinCertificates, readSigningCertificates, savedCertificates } from './saml-certificates.js';

/**
 * Fetches the provider's metadata once and saves its signing certificates. Returns the updated setup, or null when
 * nothing new was found: no saved metadata address, the address cannot be read, or the certificates are the same.
 */
export async function refreshCertificates(db: Db, orgId: string, config: SsoConfigRow): Promise<SsoConfigRow | null> {
  if (!config.idpMetadataUrl) return null;
  let fresh: string[];
  try {
    fresh = readSigningCertificates(await fetchPublicHttpsText(config.idpMetadataUrl));
  } catch {
    return null;
  }
  const saved = new Set(savedCertificates(config.idpCertificate));
  if (fresh.length === 0 || (fresh.length === saved.size && fresh.every((p) => saved.has(p)))) return null;
  await saveIdpCertificates(db, orgId, joinCertificates(fresh));
  return (await getSsoConfig(db, orgId)) ?? null;
}
