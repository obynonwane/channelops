import { readLastReplyByDomain } from '../../repositories/inbound-emails.js';
import {
  claimReplyDomain,
  getEmailDomain,
  listEmailDomains,
  saveEmailDomainChanges,
} from '../../repositories/org-email-domains.js';
import { readActiveEmailProvider } from '../active-email-provider.js';
import { readDomain, registerDomain, removeDomain, verifyDomain } from '../email-domains.js';
import { getEmailProvider, providerNameForNewDomains } from '../email-providers/registry.js';
import type { DnsRecord } from '../email-providers/provider.js';
import type { Db } from '../../db/index.js';

export const REPLY_LABEL = 'replies';

export const NO_OWN_DOMAIN_REPLIES =
  'This email service cannot receive replies on your own domain yet. Replies still come to our address.';

type Mode = 'own' | 'shared' | 'off';

export type ReplyDomainStatus = {
  id: string;
  domain: string;
  mode: Mode;
  replyDomain: string | null;
  replySubdomain: string | null;
  receivingStatus: string;
  lastReplyAt: string | null;
};

export const isVerified = (found: { status: string; records: DnsRecord[] }): boolean =>
  found.status === 'verified' &&
  found.records.some((r) => r.type === 'MX') &&
  found.records.every((r) => r.status === 'verified');

export const sharedReplyDomain = (): string | null => process.env['INBOUND_EMAIL_DOMAIN']?.trim().toLowerCase() || null;

/** For each sending domain: where its replies come to and when the last one arrived. */
export async function replyStatus(
  db: Db,
  orgId: string,
): Promise<{ sharedDomain: string | null; sharedLastReplyAt: string | null; domains: ReplyDomainStatus[] }> {
  const [domains, last] = await Promise.all([listEmailDomains(db, orgId), readLastReplyByDomain(db, orgId)]);
  const shared = sharedReplyDomain();
  return {
    sharedDomain: shared,
    sharedLastReplyAt: shared ? (last.get(shared)?.toISOString() ?? null) : null,
    domains: domains.map((d) => {
      const own = d.receivingStatus === 'verified' && d.replySubdomain ? d.replySubdomain : null;
      const replyDomain = own ?? shared;
      return {
        id: d.id,
        domain: d.domain,
        mode: own ? 'own' : shared ? 'shared' : 'off',
        replyDomain,
        replySubdomain: d.replySubdomain,
        receivingStatus: d.receivingStatus,
        lastReplyAt: own ? (last.get(own)?.toISOString() ?? null) : null,
      };
    }),
  };
}

type Outcome =
  | { ok: true; status: string; records: DnsRecord[]; created?: boolean }
  | { ok: false; error: string; code: 404 | 409 | 502 };

/** Registers `replies.<domain>` at the provider with receiving on, and keeps what it answers. Safe to call again. */
export async function setUpReplyDomain(db: Db, orgId: string, domainId: string): Promise<Outcome> {
  const row = await getEmailDomain(db, orgId, domainId);
  if (!row) return { ok: false, error: 'Domain not found', code: 404 };
  if (row.replySubdomain && row.replyProviderDomainId) return checkReplyDomain(db, orgId, domainId);
  const provider = row.provider ?? providerNameForNewDomains(process.env, await readActiveEmailProvider(db));
  if (!getEmailProvider(provider).inbound) return { ok: false, error: NO_OWN_DOMAIN_REPLIES, code: 409 };
  const name = `${REPLY_LABEL}.${row.domain}`;
  try {
    const { held, domain } = await registerDomain(name, provider, { receiving: true, tenant: orgId });
    const mine = await claimReplyDomain(db, orgId, domainId, {
      replySubdomain: name,
      replyProviderDomainId: held.providerDomainId,
      receivingProvider: held.provider,
      receivingStatus: 'pending',
    }).catch(async (err: unknown) => {
      await removeDomain(held);
      throw err;
    });
    if (!mine) {
      await removeDomain(held);
      return checkReplyDomain(db, orgId, domainId);
    }
    return { ok: true, status: 'pending', records: domain.records, created: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to set up replies', code: 502 };
  }
}

/** Asks the provider to look at the reply subdomain's DNS again and saves whether replies are on. */
export async function checkReplyDomain(db: Db, orgId: string, domainId: string): Promise<Outcome> {
  const row = await getEmailDomain(db, orgId, domainId);
  if (!row) return { ok: false, error: 'Domain not found', code: 404 };
  if (!row.replyProviderDomainId || !row.receivingProvider) {
    return { ok: false, error: 'Replies on your own domain are not set up yet.', code: 409 };
  }
  const held = { provider: row.receivingProvider, providerDomainId: row.replyProviderDomainId };
  try {
    const found = await verifyDomain(held);
    const status = isVerified(found) ? 'verified' : 'pending';
    if (status !== row.receivingStatus) await saveEmailDomainChanges(db, orgId, domainId, { receivingStatus: status });
    return { ok: true, status, records: found.records };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to check the domain', code: 502 };
  }
}

/** The records still to add for the reply subdomain, as the provider shows them. */
export async function replyDomainRecords(db: Db, orgId: string, domainId: string): Promise<Outcome> {
  const row = await getEmailDomain(db, orgId, domainId);
  if (!row) return { ok: false, error: 'Domain not found', code: 404 };
  if (!row.replyProviderDomainId || !row.receivingProvider) {
    return { ok: false, error: 'Replies on your own domain are not set up yet.', code: 409 };
  }
  try {
    const found = await readDomain({ provider: row.receivingProvider, providerDomainId: row.replyProviderDomainId });
    return { ok: true, status: row.receivingStatus, records: found.records };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to read the domain', code: 502 };
  }
}
