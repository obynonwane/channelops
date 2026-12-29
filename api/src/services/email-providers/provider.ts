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
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: string; contentType?: string }[];
};

/** The bare lower-case address in a header value such as `Ada <Ada@Example.com>`. */
export function bareAddress(value: string): string {
  const angle = /<([^<>]*)>/.exec(value);
  return (angle ? angle[1]! : value).trim().toLowerCase();
}

/** What a provider tells us when mail arrives for one of our reply addresses. The body is fetched separately. */
export type InboundNotice = {
  providerMessageId: string;
  from: string;
  to: string[];
  subject: string;
  messageId: string | null;
  receivedAt: string;
  /** Set when the provider already judged the message unacceptable (a virus, a failed sender check); it is kept as a rejection without being read. */
  rejectAs?: 'spam';
  /** Set when the sender's own check failed but its policy says to take no action, so the message is kept and shown with a note. */
  senderUnverified?: boolean;
};

export type InboundAttachmentInfo = { id: string; filename: string; contentType: string; size: number | null };

export type AuthResult = 'pass' | 'fail' | 'none';

/** A received message in our own shape, whatever company delivered it. */
export type InboundMessage = {
  providerMessageId: string;
  messageId: string | null;
  inReplyTo: string | null;
  from: string;
  to: string[];
  subject: string;
  headers: Record<string, string>;
  text: string | null;
  html: string | null;
  authentication: { spf: AuthResult; dkim: AuthResult; dmarc: AuthResult } | null;
  attachments: InboundAttachmentInfo[];
};

export type EmailEvent =
  | { type: 'bounced'; eventId: string; address: string; hard: boolean; code?: string; domain?: string }
  | { type: 'complained'; eventId: string; address: string; domain?: string };

/** The domain of a sender address, lower-case, or undefined when the value has none. */
export function domainOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const at = bareAddress(value).lastIndexOf('@');
  const domain =
    at < 0
      ? ''
      : bareAddress(value)
          .slice(at + 1)
          .toLowerCase();
  return domain || undefined;
}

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
  /** `tenant` names who the mail is sent for, so a provider that keeps reputation apart can do so; others ignore it. */
  send(message: OutgoingEmail, options?: { apiKey?: string; tenant?: string }): Promise<{ messageId: string }>;
  readonly domains?: {
    /** `receiving` also asks for the receiving record, for a reply subdomain (ADR 0037). */
    register(name: string, options?: { receiving?: boolean; tenant?: string }): Promise<ProviderDomain>;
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
  /** Receiving (ADR 0037). A provider without this part never receives mail. */
  readonly inbound?: {
    /** Checks the signature on the raw body and returns the messages it announces. Throws InvalidSignatureError when it does not match. */
    parse(input: { rawBody: string; headers: Record<string, string> }): InboundNotice[] | Promise<InboundNotice[]>;
    fetch(providerMessageId: string): Promise<InboundMessage>;
    downloadAttachment(providerMessageId: string, attachmentId: string): Promise<Buffer>;
  };
  readonly events?: {
    /** Checks the signature on the raw body and returns our own events. Throws InvalidSignatureError when it does not match. */
    parse(input: { rawBody: string; headers: Record<string, string> }): EmailEvent[] | Promise<EmailEvent[]>;
  };
  /** Whether a provider that keeps reputation apart per organisation is sending for one. `none` when it has no tenant for it. */
  readonly tenants?: {
    status(tenant: string): Promise<'healthy' | 'paused' | 'none'>;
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

/** The largest received attachment we download (spec: 10 MB). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export class AttachmentTooLargeError extends Error {
  constructor() {
    super('Attachment is larger than the limit');
  }
}

/** The message is larger than we read. It is recorded as a rejection and not asked for again. */
export class MessageTooLargeError extends Error {
  constructor() {
    super('Message is larger than the limit');
  }
}

/** The message can never be read (it is gone or unusable). It is recorded as a rejection and not asked for again. */
export class UnreadableMessageError extends Error {
  constructor(message = 'Message cannot be read') {
    super(message);
  }
}
