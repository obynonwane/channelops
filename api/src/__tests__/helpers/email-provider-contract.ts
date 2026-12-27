import { describe, it, expect } from 'vitest';
import type { EmailProvider, EmailEvent } from '../../services/email-providers/provider.js';
import { InvalidSignatureError } from '../../services/email-providers/provider.js';

export interface EmailProviderHarness {
  provider: EmailProvider;
  /** A webhook body and the headers a real delivery would carry, saying these events happened. */
  signed(events: EmailEvent[]): { rawBody: string; headers: Record<string, string> };
  /** The same body with headers that do not match. */
  unsigned(events: EmailEvent[]): { rawBody: string; headers: Record<string, string> };
}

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

    it('turns a signed bounce into our own event', () => {
      const { provider, signed } = make();
      const events = provider.events!.parse(
        signed([{ type: 'bounced', eventId: 'e1', address: 'ada@example.com', hard: true, code: '550' }]),
      );
      expect(events).toEqual([
        expect.objectContaining({ type: 'bounced', address: 'ada@example.com', hard: true, code: '550' }),
      ]);
    });

    it('turns a signed complaint into our own event', () => {
      const { provider, signed } = make();
      const events = provider.events!.parse(
        signed([{ type: 'complained', eventId: 'e2', address: 'ada@example.com' }]),
      );
      expect(events).toEqual([expect.objectContaining({ type: 'complained', address: 'ada@example.com' })]);
    });

    it('treats a soft bounce as not hard', () => {
      const { provider, signed } = make();
      const events = provider.events!.parse(
        signed([{ type: 'bounced', eventId: 'e3', address: 'b@example.com', hard: false }]),
      );
      expect(events[0]).toMatchObject({ type: 'bounced', hard: false });
    });

    it('refuses a body whose signature does not match', () => {
      const { provider, unsigned } = make();
      const call = () =>
        provider.events!.parse(unsigned([{ type: 'bounced', eventId: 'e4', address: 'ada@example.com', hard: true }]));
      expect(call).toThrow(InvalidSignatureError);
    });
  });
}
