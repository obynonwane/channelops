import {
  bareAddress,
  InvalidSignatureError,
  type EmailEvent,
  type InboundMessage,
  type InboundNotice,
  type EmailProvider,
  type OutgoingEmail,
  type ProviderDomain,
} from './provider.js';

/** An email provider that keeps everything in memory, for tests and for walking the screens without a real company. */
export class FakeEmailProvider implements EmailProvider {
  readonly name = 'fake';
  readonly sent: OutgoingEmail[] = [];
  private readonly held = new Map<string, ProviderDomain>();
  private counter = 0;
  private sentCount = 0;

  async send(message: OutgoingEmail): Promise<{ messageId: string }> {
    this.sent.push(message);
    if (this.sent.length > 200) this.sent.shift();
    return { messageId: `fake-msg-${++this.sentCount}` };
  }

  readonly domains = {
    register: async (name: string, options?: { receiving?: boolean }): Promise<ProviderDomain> => {
      const providerDomainId = `fake-dom-${++this.counter}`;
      const row: ProviderDomain = {
        providerDomainId,
        status: 'pending',
        records: [
          {
            record: 'DKIM',
            name: `fake._domainkey.${name}`,
            type: 'TXT',
            value: `p=${providerDomainId}`,
            ttl: 'Auto',
            status: 'pending',
          },
          ...(options?.receiving
            ? [
                {
                  record: 'Receiving',
                  name,
                  type: 'MX',
                  value: 'receive.fake.example',
                  priority: 1,
                  ttl: 'Auto',
                  status: 'pending',
                },
              ]
            : []),
        ],
      };
      this.held.set(providerDomainId, row);
      return row;
    },
    read: async (providerDomainId: string): Promise<ProviderDomain> => {
      const row = this.held.get(providerDomainId);
      if (!row) throw new Error('Domain not found');
      return row;
    },
    verify: async (providerDomainId: string): Promise<void> => {
      const row = await this.domains.read(providerDomainId);
      this.held.set(providerDomainId, {
        ...row,
        status: 'verified',
        records: row.records.map((r) => ({ ...r, status: 'verified' })),
      });
    },
    remove: async (providerDomainId: string): Promise<void> => {
      this.held.delete(providerDomainId);
    },
  };

  readonly dnsGuide = {
    records: (domain: string) => [
      { type: 'TXT', name: '@', value: `v=spf1 include:fake.example ~all`, purpose: `SPF for ${domain}` },
    ],
    check: async () => [{ type: 'TXT', name: '@', verified: false }],
  };

  readonly events = {
    parse: ({ rawBody, headers }: { rawBody: string; headers: Record<string, string> }): EmailEvent[] => {
      if (headers['x-fake-signature'] !== 'ok') throw new InvalidSignatureError();
      return (JSON.parse(rawBody) as { events: EmailEvent[] }).events;
    },
  };

  private readonly received = new Map<string, { message: InboundMessage; files: Map<string, Buffer> }>();

  readonly inbound = {
    parse: ({ rawBody, headers }: { rawBody: string; headers: Record<string, string> }): InboundNotice[] => {
      if (headers['x-fake-signature'] !== 'ok') throw new InvalidSignatureError();
      return (JSON.parse(rawBody) as { inbound: InboundNotice[] }).inbound.map((n) => ({
        ...n,
        from: bareAddress(n.from),
        to: n.to.map(bareAddress),
      }));
    },
    fetch: async (providerMessageId: string): Promise<InboundMessage> => {
      const row = this.received.get(providerMessageId);
      if (!row) throw new Error('Message not found');
      return { ...row.message, from: bareAddress(row.message.from), to: row.message.to.map(bareAddress) };
    },
    downloadAttachment: async (providerMessageId: string, attachmentId: string): Promise<Buffer> => {
      const file = this.received.get(providerMessageId)?.files.get(attachmentId);
      if (!file) throw new Error('Attachment not found');
      return file;
    },
  };

  /** Makes a message exist at the provider and returns the webhook that announces it. */
  receive(
    message: InboundMessage,
    files: Record<string, Buffer> = {},
  ): { rawBody: string; headers: Record<string, string> } {
    this.received.set(message.providerMessageId, { message, files: new Map(Object.entries(files)) });
    const notice: InboundNotice = {
      providerMessageId: message.providerMessageId,
      from: message.from,
      to: message.to,
      subject: message.subject,
      messageId: message.messageId,
      receivedAt: new Date().toISOString(),
    };
    return { rawBody: JSON.stringify({ inbound: [notice] }), headers: { 'x-fake-signature': 'ok' } };
  }

  /** A webhook body and headers saying these events happened. */
  signed(events: EmailEvent[]): { rawBody: string; headers: Record<string, string> } {
    return { rawBody: JSON.stringify({ events }), headers: { 'x-fake-signature': 'ok' } };
  }
}
