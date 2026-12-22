import type { Db } from '../db/index.js';
import { fetchPublicHttpsText } from '../lib/safe-fetch.js';
import { getSsoConfig, saveIdpCertificates, type SsoConfigRow } from '../repositories/sso-configs.js';
import { joinCertificates, readSigningCertificates, savedCertificates } from './saml-certificates.js';

const MIN_GAP_MS = 60_000;
const lastRead = new Map<string, number>();

/**
 * Fetches the provider's metadata once and saves its signing certificates. Returns the updated setup, or null when
 * nothing new was found: no saved metadata address, the address cannot be read, or the certificates are the same.
 * Reads at most once a minute for an organisation, so a flood of bad replies cannot become a flood of fetches.
 */
export async function refreshCertificates(db: Db, orgId: string, config: SsoConfigRow): Promise<SsoConfigRow | null> {
  if (!config.idpMetadataUrl) return null;
  const now = Date.now();
  if (now - (lastRead.get(orgId) ?? 0) < MIN_GAP_MS) return null;
  lastRead.set(orgId, now);
  let fresh: string[];
  try {
    fresh = readSigningCertificates(await fetchPublicHttpsText(config.idpMetadataUrl), config.idpEntityId);
  } catch (err) {
    console.warn(
      `[saml] could not refresh certificates for ${orgId}: ${err instanceof Error ? err.message : 'unknown'}`,
    );
    return null;
  }
  const saved = new Set(savedCertificates(config.idpCertificate));
  if (fresh.length === 0 || (fresh.length === saved.size && fresh.every((p) => saved.has(p)))) return null;
  await saveIdpCertificates(db, orgId, joinCertificates(fresh));
  return (await getSsoConfig(db, orgId)) ?? null;
}

export function resetRefreshThrottle(): void {
  lastRead.clear();
}
