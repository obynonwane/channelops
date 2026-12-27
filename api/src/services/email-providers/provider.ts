/** What every email company adapter implements (ADR 0036). A provider sends mail, holds sending domains and reports bounces. */

export type DnsRecord = {
  record: string;
  name: string;
  type: string;
  value: string;
  ttl: string;
  status: string;
  priority?: number;
  purpose?: string;
};

/** `status` is the provider's own word; only `verified` means a domain can be sent from. */
export type ProviderDomain = {
  providerDomainId: string;
  status: string;
  records: DnsRecord[];
};

/** What a customer adds at their DNS host, and whether it is there, for a domain set up without the provider's own domain API. */
export type DnsGuideRecord = { type: string; name: string; value: string; purpose: string };
export type DnsCheck = { type: string; name: string; verified: boolean };

export type OutgoingEmail = {
  to: string | string[];
  from: string;
  fromName?: string;
  subject: string;
  html?: string;
  text?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: string; contentType?: string }[];
};

export type EmailEvent =
  | { type: 'bounced'; eventId: string; address: string; hard: boolean; code?: string }
  | { type: 'complained'; eventId: string; address: string };

/** `{ attachments }` in the shape one provider wants, or nothing when the message has none, to spread into a request. */
export function attachmentsFor<T>(
  message: OutgoingEmail,
  shape: (a: NonNullable<OutgoingEmail['attachments']>[number]) => T,
): { attachments?: T[] } {
  return message.attachments && message.attachments.length > 0 ? { attachments: message.attachments.map(shape) } : {};
}

export interface EmailProvider {
  readonly name: string;
  /** False when the provider needs a key or setting that is not there. */
  configured?(): boolean;
  send(message: OutgoingEmail, options?: { apiKey?: string }): Promise<{ messageId: string }>;
  readonly domains?: {
    register(name: string): Promise<ProviderDomain>;
    read(providerDomainId: string): Promise<ProviderDomain>;
    verify(providerDomainId: string): Promise<void>;
    remove(providerDomainId: string): Promise<void>;
  };
  /** Whether a customer's own key is accepted by the provider. */
  readonly checkKey?: (apiKey: string) => Promise<boolean>;
  readonly dnsGuide?: {
    records(domain: string): DnsGuideRecord[];
    check(domain: string): Promise<DnsCheck[]>;
  };
  readonly events?: {
    /** Checks the signature on the raw body and returns our own events. Throws InvalidSignatureError when it does not match. */
    parse(input: { rawBody: string; headers: Record<string, string> }): EmailEvent[];
  };
}

export class InvalidSignatureError extends Error {
  constructor(message = 'Invalid webhook signature') {
    super(message);
  }
}

export class InvalidPayloadError extends Error {
  constructor(message = 'Invalid JSON body') {
    super(message);
  }
}

/** The provider needs a key or secret that is not set. */
export class NotConfiguredError extends Error {}
