import type { Db } from '../db/index.js';
import { findEmailDomainByName } from '../repositories/org-email-domains.js';
import { bareAddress } from './email-providers/provider.js';
import type { SendOptions } from './mailer.js';

/**
 * How to send mail for an organisation from this address: through the provider that holds its verified sending domain,
 * naming the organisation as the tenant. An address on no verified domain of the organisation is platform mail.
 */
export async function sendingFor(db: Db, orgId: string, fromEmail: string): Promise<SendOptions> {
  const address = bareAddress(fromEmail);
  const at = address.lastIndexOf('@');
  if (at < 0) return {};
  const domain = await findEmailDomainByName(db, orgId, address.slice(at + 1).toLowerCase());
  return domain?.status === 'verified' ? { provider: domain.provider, tenant: orgId } : {};
}
