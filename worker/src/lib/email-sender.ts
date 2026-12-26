type SenderDomain = {
  id: string;
  domain: string;
  status: string;
  isPrimary: boolean;
  fromAddress: string | null;
};
type SenderSpace = { emailDomainId?: string | null; emailFromAddress?: string | null };

/**
 * The domain an email announcement is sent from, or null when it is not verified (the email connection's own address
 * is used then). The announcement's domain wins, then the Space's, then the organisation's primary.
 */
export function chooseSenderDomain<D extends SenderDomain>(pick: {
  announcementDomainId: string;
  space: SenderSpace | undefined;
  domains: D[];
}): D | null {
  const { announcementDomainId, space, domains } = pick;
  const byId = (id: string | null | undefined) => (id ? domains.find((d) => d.id === id) : undefined);
  const domain = byId(announcementDomainId) ?? byId(space?.emailDomainId) ?? domains.find((d) => d.isPrimary);
  return domain && domain.status === 'verified' ? domain : null;
}

/**
 * The address an email announcement is sent from: the announcement's domain, else the Space's, else the organisation's
 * primary; the Space's address, else the domain's, else "noreply". Null when that domain is not verified (the email
 * connection's own address is used). web/src/lib/sender-address.ts holds the same rule for the composer preview; both
 * run tools/fixtures/email-sender-cases.json.
 */
export function chooseSenderAddress(pick: {
  announcementDomainId: string;
  space: SenderSpace | undefined;
  domains: SenderDomain[];
}): string | null {
  const domain = chooseSenderDomain(pick);
  if (!domain) return null;
  const local = pick.space?.emailFromAddress?.trim() || domain.fromAddress?.trim() || 'noreply';
  return `${local}@${domain.domain}`;
}
