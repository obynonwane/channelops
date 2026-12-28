import { describe, it, expect } from 'vitest';
import type { EmailProvider, EmailEvent, InboundMessage } from '../../services/email-providers/provider.js';
import { InvalidSignatureError } from '../../services/email-providers/provider.js';

export interface EmailProviderHarness {
  provider: EmailProvider;
  /** A webhook body and the headers a real delivery would carry, saying these events happened. */
  signed(events: EmailEvent[]): { rawBody: string; headers: Record<string, string> };
  /** The same body with headers that do not match. */
  unsigned(events: EmailEvent[]): { rawBody: string; headers: Record<string, string> };
  /** For an adapter that receives: makes the message exist at the provider and returns the signed webhook announcing it. */
  receive?(
    message: InboundMessage,
    files?: Record<string, Buffer>,
  ): { rawBody: string; headers: Record<string, string> };
  /** The same announcement with headers that do not match. */
  receiveUnsigned?(message: InboundMessage): { rawBody: string; headers: Record<string, string> };
}

export const inboundCase: InboundMessage = {
  providerMessageId: 'in-1',
  messageId: '<reply-1@partner.example>',
  inReplyTo: '<sent-1@acme.example>',
  from: 'ada@example.com',
  to: ['r+tok123@inbound.acme.example'],
  subject: 'Re: Hello',
  headers: { 'in-reply-to': '<sent-1@acme.example>' },
  text: 'Thanks, done.',
  html: null,
  authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
  attachments: [{ id: 'att-1', filename: 'proof.pdf', contentType: 'application/pdf', size: 5 }],
};

const message = { to: 'ada@example.com', from: 'news@acme.example', subject: 'Hello', text: 'Hi' };

/** What every email provider adapter must do (ADR 0036). Run it against each adapter with its network call replaced. */
export function runEmailProviderContract(name: string, make: () => EmailProviderHarness): void {
  describe(`email provider contract: ${name}`, () => {
    it('sends a message and returns the provider’s message id', async () => {
      const { provider } = make();
      const sent = await provider.send(message);
      expect(sent.messageId).not.toBe('');
    });

    it('registers a domain, reads it back with DNS records, verifies it and removes it', async () => {
      const { provider } = make();
      const domains = provider.domains;
      expect(domains).toBeDefined();
      const registered = await domains!.register('news.acme.example');
      expect(registered.providerDomainId).not.toBe('');
      expect(registered.records.length).toBeGreaterThan(0);
      for (const record of registered.records) {
        expect(['TXT', 'CNAME', 'MX']).toContain(record.type);
        expect(record.name).not.toBe('');
        expect(record.value).not.toBe('');
      }
      const read = await domains!.read(registered.providerDomainId);
      expect(read.providerDomainId).toBe(registered.providerDomainId);
      await expect(domains!.verify(registered.providerDomainId)).resolves.toBeUndefined();
      await expect(domains!.remove(registered.providerDomainId)).resolves.toBeUndefined();
    });

    it('turns a signed bounce into our own event', async () => {
      const { provider, signed } = make();
      const events = await provider.events!.parse(
        signed([{ type: 'bounced', eventId: 'e1', address: 'ada@example.com', hard: true, code: '550' }]),
      );
      expect(events).toEqual([
        expect.objectContaining({ type: 'bounced', address: 'ada@example.com', hard: true, code: '550' }),
      ]);
    });

    it('turns a signed complaint into our own event', async () => {
      const { provider, signed } = make();
      const events = await provider.events!.parse(
        signed([{ type: 'complained', eventId: 'e2', address: 'ada@example.com' }]),
      );
      expect(events).toEqual([expect.objectContaining({ type: 'complained', address: 'ada@example.com' })]);
    });

    it('treats a soft bounce as not hard', async () => {
      const { provider, signed } = make();
      const events = await provider.events!.parse(
        signed([{ type: 'bounced', eventId: 'e3', address: 'b@example.com', hard: false }]),
      );
      expect(events[0]).toMatchObject({ type: 'bounced', hard: false });
    });

    it('refuses a body whose signature does not match', async () => {
      const { provider, unsigned } = make();
      const call = async () =>
        provider.events!.parse(unsigned([{ type: 'bounced', eventId: 'e4', address: 'ada@example.com', hard: true }]));
      await expect(call()).rejects.toThrow(InvalidSignatureError);
    });

    it('turns a signed received-mail webhook into our own notice, without the body', async () => {
      const { provider, receive } = make();
      expect(Boolean(provider.inbound)).toBe(Boolean(receive));
      if (!provider.inbound || !receive) return;
      const notices = await provider.inbound.parse(receive(inboundCase, { 'att-1': Buffer.from('%PDF-') }));
      expect(notices).toEqual([
        expect.objectContaining({
          providerMessageId: 'in-1',
          from: 'ada@example.com',
          to: ['r+tok123@inbound.acme.example'],
          subject: 'Re: Hello',
          messageId: '<reply-1@partner.example>',
        }),
      ]);
      expect(JSON.stringify(notices)).not.toContain('Thanks, done.');
    });

    it('fetches the full received message in our own shape', async () => {
      const { provider, receive } = make();
      expect(Boolean(provider.inbound)).toBe(Boolean(receive));
      if (!provider.inbound || !receive) return;
      receive(inboundCase, { 'att-1': Buffer.from('%PDF-') });
      const full = await provider.inbound.fetch('in-1');
      expect(full).toMatchObject({
        providerMessageId: 'in-1',
        from: 'ada@example.com',
        to: ['r+tok123@inbound.acme.example'],
        text: 'Thanks, done.',
        inReplyTo: '<sent-1@acme.example>',
        authentication: { dmarc: 'pass' },
      });
      expect(full.attachments).toEqual([expect.objectContaining({ id: 'att-1', filename: 'proof.pdf' })]);
    });

    it('downloads a received attachment', async () => {
      const { provider, receive } = make();
      expect(Boolean(provider.inbound)).toBe(Boolean(receive));
      if (!provider.inbound || !receive) return;
      receive(inboundCase, { 'att-1': Buffer.from('%PDF-') });
      const file = await provider.inbound.downloadAttachment('in-1', 'att-1');
      expect(file.toString()).toBe('%PDF-');
    });

    it('hands over bare lower-case addresses when the provider sends names and angle brackets', async () => {
      const { provider, receive } = make();
      if (!provider.inbound || !receive) return;
      const named = {
        ...inboundCase,
        providerMessageId: 'in-2',
        from: 'Ada Lovelace <Ada@Example.com>',
        to: ['Acme Replies <r+tok123@inbound.acme.example>'],
      };
      const [notice] = await provider.inbound.parse(receive(named));
      expect(notice).toMatchObject({ from: 'ada@example.com', to: ['r+tok123@inbound.acme.example'] });
      const full = await provider.inbound.fetch('in-2');
      expect(full).toMatchObject({ from: 'ada@example.com', to: ['r+tok123@inbound.acme.example'] });
    });

    it('refuses a received-mail webhook whose signature does not match', async () => {
      const { provider, receiveUnsigned } = make();
      expect(Boolean(provider.inbound)).toBe(Boolean(receiveUnsigned));
      if (!provider.inbound || !receiveUnsigned) return;
      await expect(Promise.resolve().then(() => provider.inbound!.parse(receiveUnsigned(inboundCase)))).rejects.toThrow(
        InvalidSignatureError,
      );
    });
  });
}
