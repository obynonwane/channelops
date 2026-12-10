/**
 * Returns the correct web base URL for an org.
 *
 * Priority:
 *   1. Enterprise custom domain  → https://portal.acmecorp.com
 *   2. Slug subdomain            → https://acmecorp.channelops.io
 *   3. Default                   → APP_URL env var
 *
 * The subdomain variant is only applied in production so local dev
 * always uses APP_URL without requiring wildcard DNS locally.
 */

import { webAppUrl } from './web-url.js';

const SUBDOMAIN_SENDER_PLANS = new Set(['growth', 'scale', 'enterprise']);

export function orgBaseUrl(org: { slug: string; plan?: string | null; customDomain?: string | null }): string {
  const appUrl = webAppUrl('http://localhost:3000');

  if (org.customDomain) {
    return `https://${org.customDomain}`;
  }

  if (process.env['NODE_ENV'] === 'production') {
    const base = process.env['CHANNELOPS_BASE_DOMAIN'] ?? 'channelops.io';
    return `https://${org.slug}.${base}`;
  }

  return appUrl;
}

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
