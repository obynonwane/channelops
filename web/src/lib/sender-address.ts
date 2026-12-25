type SenderDomain = { id: string; domain: string; status: string; isPrimary: boolean; fromAddress: string };
type SenderSpace = { emailDomainId?: string | null; emailFromAddress?: string | null };

/**
 * The address an email announcement is sent from, chosen as the worker chooses it (processors/announcement.ts): the
 * announcement's domain, else the Space's, else the organisation's primary; the Space's address, else the domain's,
 * else "noreply". Null when that domain is not verified: the worker then sends from the email connection.
 */
export function senderAddress(pick: {
  announcementDomainId: string;
  space: SenderSpace | undefined;
  domains: SenderDomain[];
}): string | null {
  const { announcementDomainId, space, domains } = pick;
  const byId = (id: string | null | undefined) => (id ? domains.find((d) => d.id === id) : undefined);
  const domain = byId(announcementDomainId) ?? byId(space?.emailDomainId) ?? domains.find((d) => d.isPrimary);
  if (!domain || domain.status !== 'verified') return null;
  const local = space?.emailFromAddress?.trim() || domain.fromAddress.trim() || 'noreply';
  return `${local}@${domain.domain}`;
}
