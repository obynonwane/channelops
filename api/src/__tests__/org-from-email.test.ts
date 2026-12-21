import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { orgFromEmail } from '../lib/org-url.js';

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('EMAIL_FROM', 'noreply@shared.test');
  vi.stubEnv('CHANNELOPS_BASE_DOMAIN', 'platform.example');
});

afterEach(() => vi.unstubAllEnvs());

describe('the From address of invite email', () => {
  it.each(['trial', 'seat', 'enterprise', 'growth', 'scale'])(
    'uses the shared platform address on the %s plan',
    (plan) => {
      const org = { slug: 'acme', plan };
      expect(orgFromEmail(org)).toBe('noreply@shared.test');
    },
  );

  it("uses the company's own email domain once it is verified", () => {
    const org = { slug: 'acme', plan: 'seat', emailDomain: 'acme.test', emailDomainVerified: true };
    expect(orgFromEmail(org)).toBe('noreply@acme.test');
  });

  it('ignores an email domain that is not verified', () => {
    expect(
      orgFromEmail({ slug: 'acme', plan: 'enterprise', emailDomain: 'acme.test', emailDomainVerified: false }),
    ).toBe('noreply@shared.test');
  });
});
