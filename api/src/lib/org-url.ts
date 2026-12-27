/**
 * Returns the From email address for org-branded outbound emails.
 * Uses the org's verified email domain if it has one, otherwise the shared
 * platform address from EMAIL_FROM, on every plan.
 */
/** The provider that holds the organisation's own sending domain, when mail is sent from it (the first provider, ADR 0036). */
export function orgFromProvider(org: { emailDomain?: string | null; emailDomainVerified?: boolean | null }) {
  return org.emailDomain && org.emailDomainVerified ? 'resend' : undefined;
}

export function orgFromEmail(org: { emailDomain?: string | null; emailDomainVerified?: boolean | null }): string {
  if (org.emailDomain && org.emailDomainVerified) {
    return `noreply@${org.emailDomain}`;
  }

  return process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';
}
