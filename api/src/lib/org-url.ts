const SUBDOMAIN_SENDER_PLANS = new Set(['growth', 'scale', 'enterprise']);

/**
 * Returns the From email address for org-branded outbound emails.
 * Uses the org's verified custom domain if available. Otherwise the shared
 * platform address from EMAIL_FROM, except on the older paid plans, which
 * already send from their slug subdomain. The subdomain is not verified with
 * the mail provider for any other org, so a seat org keeps the shared address.
 */
export function orgFromEmail(org: {
  slug: string;
  plan?: string | null;
  emailDomain?: string | null;
  emailDomainVerified?: boolean | null;
}): string {
  if (org.emailDomain && org.emailDomainVerified) {
    return `noreply@${org.emailDomain}`;
  }

  const defaultFrom = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';

  if (SUBDOMAIN_SENDER_PLANS.has(org.plan ?? '') && process.env['NODE_ENV'] === 'production') {
    const baseFrom = process.env['CHANNELOPS_BASE_DOMAIN'] ?? 'channelops.io';
    return `noreply@${org.slug}.${baseFrom}`;
  }

  return defaultFrom;
}
