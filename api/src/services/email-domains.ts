import { getDb } from '../database.js';
import type { orgEmailDomains } from '../db/index.js';
import { readActiveEmailProvider } from './active-email-provider.js';
import { getEmailProvider, providerNameForNewDomains } from './email-providers/registry.js';
import type { ProviderDomain } from './email-providers/provider.js';

/** Where a domain is held: the provider and that provider's id for it. */
export type HeldDomain = { provider: string; providerDomainId: string };

type DomainRow = Pick<typeof orgEmailDomains.$inferSelect, 'provider' | 'providerDomainId' | 'resendDomainId'>;

/** The single-domain setting on an organisation stores only a provider id, and was only ever kept for the first provider. */
export const SINGLE_DOMAIN_PROVIDER = 'resend';

export const NOT_REGISTERED = 'This domain is not yet registered with the email provider.';

function domainsOf(provider: string) {
  const domains = getEmailProvider(provider).domains;
  if (!domains) throw new Error('This email provider cannot manage sending domains.');
  return domains;
}

/** The provider id of a row, from the new column or, for a row written before it, the old one. */
export function heldBy(row: DomainRow): HeldDomain | null {
  const providerDomainId = row.providerDomainId ?? row.resendDomainId;
  return providerDomainId ? { provider: row.provider ?? 'resend', providerDomainId } : null;
}

export const heldBySingleDomain = (providerDomainId: string | null | undefined): HeldDomain | null =>
  providerDomainId ? { provider: SINGLE_DOMAIN_PROVIDER, providerDomainId } : null;

/** The columns to save for a domain just registered. The old provider column is still written while it exists. */
export function columnsFor(held: HeldDomain) {
  return {
    provider: held.provider,
    providerDomainId: held.providerDomainId,
    resendDomainId: held.provider === 'resend' ? held.providerDomainId : null,
  };
}

export async function registerDomain(
  name: string,
  provider?: string,
  options?: { receiving?: boolean; tenant?: string },
): Promise<{ held: HeldDomain; domain: ProviderDomain }> {
  const chosen = provider ?? providerNameForNewDomains(process.env, await readActiveEmailProvider(getDb()));
  const domain = await domainsOf(chosen).register(name, options);
  return { held: { provider: chosen, providerDomainId: domain.providerDomainId }, domain };
}

export const readDomain = (held: HeldDomain): Promise<ProviderDomain> =>
  domainsOf(held.provider).read(held.providerDomainId);

/** Asks the provider to look at the DNS again, then reads what it found. */
export async function verifyDomain(held: HeldDomain): Promise<ProviderDomain> {
  const domains = domainsOf(held.provider);
  await domains.verify(held.providerDomainId).catch(() => undefined);
  return domains.read(held.providerDomainId);
}

/** Removing a domain from the provider must not stop us removing it from our list, so a failure is not an error. */
export async function removeDomain(held: HeldDomain): Promise<void> {
  try {
    await domainsOf(held.provider).remove(held.providerDomainId);
  } catch {
    // The domain may already be gone at the provider.
  }
}

/** The DNS help for the email connection screen, from the provider that new domains go to. */
export function dnsGuide() {
  const guide =
    getEmailProvider(providerNameForNewDomains(process.env)).dnsGuide ??
    getEmailProvider(SINGLE_DOMAIN_PROVIDER).dnsGuide;
  if (!guide) throw new Error('This email provider has no DNS guide.');
  return guide;
}
