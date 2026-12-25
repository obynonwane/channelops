import { describe, it, expect } from 'vitest';
import { senderAddress } from '../lib/sender-address';

const org = { id: 'd1', domain: 'org.example', status: 'verified', isPrimary: true, fromAddress: 'hello' };
const mail = { id: 'd2', domain: 'mail.example', status: 'verified', isPrimary: false, fromAddress: '' };
const pending = { id: 'd3', domain: 'new.example', status: 'pending', isPrimary: false, fromAddress: '' };
const noSender = { emailDomainId: null, emailFromAddress: '' };

describe('senderAddress: the address the worker sends an email announcement from', () => {
  it('uses the organisation primary domain and its default address when the Space has no sender', () => {
    expect(senderAddress({ announcementDomainId: '', space: noSender, domains: [mail, org] })).toBe(
      'hello@org.example',
    );
  });

  it('falls back to noreply when the domain has no default address', () => {
    const bare = { ...org, fromAddress: '' };
    expect(senderAddress({ announcementDomainId: '', space: noSender, domains: [bare] })).toBe('noreply@org.example');
  });

  it("uses the Space's domain and prefix when it has its own sender", () => {
    const space = { emailDomainId: 'd2', emailFromAddress: 'alpha' };
    expect(senderAddress({ announcementDomainId: '', space, domains: [org, mail] })).toBe('alpha@mail.example');
  });

  it('lets the announcement choose another domain, keeping the Space prefix', () => {
    const space = { emailDomainId: 'd2', emailFromAddress: 'alpha' };
    expect(senderAddress({ announcementDomainId: 'd1', space, domains: [org, mail] })).toBe('alpha@org.example');
  });

  it("falls back to the primary domain when the Space's domain is not in the list", () => {
    const space = { emailDomainId: 'gone', emailFromAddress: '' };
    expect(senderAddress({ announcementDomainId: '', space, domains: [org] })).toBe('hello@org.example');
  });

  it('answers null when the chosen domain is not verified, because the worker then sends from the connection', () => {
    const space = { emailDomainId: 'd3', emailFromAddress: 'alpha' };
    expect(senderAddress({ announcementDomainId: '', space, domains: [org, pending] })).toBeNull();
  });

  it('answers null when there is no domain at all', () => {
    expect(senderAddress({ announcementDomainId: '', space: noSender, domains: [] })).toBeNull();
  });

  it('works without a Space', () => {
    expect(senderAddress({ announcementDomainId: '', space: undefined, domains: [org] })).toBe('hello@org.example');
  });
});
