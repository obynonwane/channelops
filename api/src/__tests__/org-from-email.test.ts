import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { orgFromEmail } from '../lib/org-url.js';

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('EMAIL_FROM', 'noreply@shared.test');
});

afterEach(() => vi.unstubAllEnvs());

const company = (plan: string, domain: { emailDomain: string | null; emailDomainVerified: boolean }) => ({
  slug: 'acme',
  plan,
  ...domain,
});
const noDomain = { emailDomain: null, emailDomainVerified: false };

describe('the From address of invite email', () => {
  it.each(['trial', 'seat', 'enterprise', 'growth', 'scale'])(
    'uses the shared platform address on the %s plan',
    (plan) => {
      const from = orgFromEmail(company(plan, noDomain));
      expect(from).toBe('noreply@shared.test');
      expect(from).not.toContain('acme');
    },
  );

  it("uses the company's own email domain once it is verified", () => {
    const org = company('seat', { emailDomain: 'acme.test', emailDomainVerified: true });
    expect(orgFromEmail(org)).toBe('noreply@acme.test');
  });

  it('ignores an email domain that is not verified', () => {
    const org = company('enterprise', { emailDomain: 'acme.test', emailDomainVerified: false });
    expect(orgFromEmail(org)).toBe('noreply@shared.test');
  });
});
