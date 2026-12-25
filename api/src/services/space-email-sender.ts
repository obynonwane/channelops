import type { Db } from '../db/index.js';
import { getEmailDomain } from '../repositories/org-email-domains.js';

/** The domain a Space sends from must belong to the organisation and be verified; keeping the domain it already has is always allowed. */
export async function senderDomainError(
  db: Db,
  orgId: string,
  domainId: string | null | undefined,
  currentId: string | null,
) {
  if (!domainId) return null;
  const domain = await getEmailDomain(db, orgId, domainId);
  if (!domain) return { error: 'Domain not found in this organisation', status: 404 as const };
  if (domain.status !== 'verified' && domain.id !== currentId)
    return { error: 'That domain is not verified yet.', status: 400 as const };
  return null;
}
