import { describe, expect, it } from 'vitest';
import { columnsFor, heldBy, heldBySingleDomain } from '../services/email-domains.js';
import { providerNameForNewDomains } from '../services/email-providers/registry.js';

describe('which provider holds a domain', () => {
  it('uses the new columns', () => {
    expect(heldBy({ provider: 'fake', providerDomainId: 'f1', resendDomainId: null })).toEqual({
      provider: 'fake',
      providerDomainId: 'f1',
    });
  });

  it('falls back to the old column and the first provider for an older row', () => {
    expect(heldBy({ provider: null as unknown as string, providerDomainId: null, resendDomainId: 'r1' })).toEqual({
      provider: 'resend',
      providerDomainId: 'r1',
    });
  });

  it('is nothing when no id was saved', () => {
    expect(heldBy({ provider: 'resend', providerDomainId: null, resendDomainId: null })).toBeNull();
    expect(heldBySingleDomain(null)).toBeNull();
  });

  it('keeps the single-domain setting with the first provider', () => {
    expect(heldBySingleDomain('r2')).toEqual({ provider: 'resend', providerDomainId: 'r2' });
  });

  it('writes the old column only for the first provider', () => {
    expect(columnsFor({ provider: 'resend', providerDomainId: 'r1' }).resendDomainId).toBe('r1');
    expect(columnsFor({ provider: 'fake', providerDomainId: 'f1' }).resendDomainId).toBeNull();
  });
});

describe('where a new domain is registered', () => {
  it('is the first provider by default', () => {
    expect(providerNameForNewDomains({})).toBe('resend');
  });

  it('is the forced provider when it manages domains', () => {
    expect(providerNameForNewDomains({ EMAIL_PROVIDER: 'fake', NODE_ENV: 'test' })).toBe('fake');
  });

  it('ignores a forced provider that cannot manage domains, or an unknown one', () => {
    expect(providerNameForNewDomains({ EMAIL_PROVIDER: 'mailpit' })).toBe('resend');
    expect(providerNameForNewDomains({ EMAIL_PROVIDER: 'nope' })).toBe('resend');
  });
});
