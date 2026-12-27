import { describe, it, expect, vi, afterEach } from 'vitest';
import { providerNameFor, getEmailProvider, UnknownEmailProviderError } from '../services/email-providers/registry.js';

afterEach(() => vi.unstubAllEnvs());

describe('which provider sends platform mail', () => {
  it('uses the one EMAIL_PROVIDER names, and mailpit means smtp', () => {
    vi.stubEnv('EMAIL_PROVIDER', 'mailtrap');
    expect(providerNameFor(process.env)).toBe('mailtrap');
    vi.stubEnv('EMAIL_PROVIDER', 'mailpit');
    expect(providerNameFor(process.env)).toBe('smtp');
  });

  it('uses the active provider in production when EMAIL_PROVIDER is empty', () => {
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(providerNameFor(process.env)).toBe('resend');
    expect(providerNameFor(process.env, 'fake')).toBe('fake');
  });

  it('sends to SMTP or Mailpit in development and to Mailtrap in tests', () => {
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('DEV_SMTP_HOST', '');
    vi.stubEnv('MAILTRAP_API_TOKEN', '');
    vi.stubEnv('NODE_ENV', 'development');
    expect(providerNameFor(process.env)).toBe('smtp');
    vi.stubEnv('NODE_ENV', 'test');
    expect(providerNameFor(process.env)).toBe('mailtrap');
  });

  it('finds an adapter by name and refuses an unknown one in plain words', () => {
    expect(getEmailProvider('resend').name).toBe('resend');
    expect(() => getEmailProvider('nobody')).toThrow(UnknownEmailProviderError);
    expect(() => getEmailProvider('nobody')).toThrow(/No email provider is set up under the name "nobody"/);
  });
});
