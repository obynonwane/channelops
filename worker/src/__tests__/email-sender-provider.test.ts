import { describe, it, expect } from 'vitest';
import { emailSender } from '../lib/email-sender.js';

const domain = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  domain: 'org.example',
  status: 'verified',
  isPrimary: true,
  fromAddress: 'news',
  provider: 'fake',
  ...over,
});
const connection = { fromEmail: 'conn@x.example', fromName: 'Conn' };

describe('emailSender names the provider that holds the chosen domain', () => {
  it('returns the provider of the domain the email is sent from', () => {
    const sender = emailSender({ announcementDomainId: '', space: undefined, domains: [domain()] }, connection);
    expect(sender).toMatchObject({ fromEmail: 'news@org.example', provider: 'fake' });
  });

  it('names no provider for the connection address, so platform mail rules apply', () => {
    const sender = emailSender(
      { announcementDomainId: '', space: undefined, domains: [domain({ status: 'pending' })] },
      connection,
    );
    expect(sender).toEqual(connection);
  });

  it('names no provider for a domain stored before providers were recorded', () => {
    const sender = emailSender(
      { announcementDomainId: '', space: undefined, domains: [domain({ provider: null })] },
      connection,
    );
    expect(sender.provider).toBeUndefined();
  });
});
