import {
  InvalidSignatureError,
  type EmailEvent,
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
    register: async (name: string): Promise<ProviderDomain> => {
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

  /** A webhook body and headers saying these events happened. */
  signed(events: EmailEvent[]): { rawBody: string; headers: Record<string, string> } {
    return { rawBody: JSON.stringify({ events }), headers: { 'x-fake-signature': 'ok' } };
  }
}
