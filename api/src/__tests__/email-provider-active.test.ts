import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const readActive = vi.fn();
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../db/lib/system-settings.js', () => ({ getAppName: async () => 'ChannelOps' }));
vi.mock('../services/active-email-provider.js', () => ({
  readActiveEmailProvider: (...a: unknown[]) => readActive(...a),
}));

const { emailConfigured, sendEmail } = await import('../services/mailer.js');
const { registerDomain } = await import('../services/email-domains.js');
const { getEmailProvider, productionProviderNames } = await import('../services/email-providers/registry.js');
const { FakeEmailProvider } = await import('../services/email-providers/fake.js');

const here = dirname(fileURLToPath(import.meta.url));
const names = JSON.parse(readFileSync(resolve(here, '../../../tools/fixtures/email-provider-names.json'), 'utf8')) as {
  production: string[];
};
const message = { to: 'a@example.com', subject: 's', text: 't', plain: true };
const fetchOk = () => vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });

beforeEach(() => {
  vi.stubEnv('EMAIL_PROVIDER', '');
  vi.stubEnv('RESEND_API_KEY', 're_platform');
  readActive.mockReset().mockResolvedValue('resend');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('providers that can send in production', () => {
  it('are the ones in the shared list, which the worker checks too', () => {
    expect(productionProviderNames()).toEqual(names.production);
  });
});

describe('platform mail in production', () => {
  beforeEach(() => vi.stubEnv('NODE_ENV', 'production'));

  it('goes through the provider staff chose', async () => {
    readActive.mockResolvedValue('nope');
    await expect(sendEmail(message)).rejects.toThrow(/nope/);
    expect(readActive).toHaveBeenCalled();
  });

  it('goes through the provider that holds the sending domain, without reading the setting', async () => {
    const fetchMock = fetchOk();
    vi.stubGlobal('fetch', fetchMock);
    await sendEmail(message, { provider: 'resend' });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
    expect(readActive).not.toHaveBeenCalled();
  });

  it('skips the setting when EMAIL_PROVIDER forces a provider', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'resend');
    vi.stubGlobal('fetch', fetchOk());
    await sendEmail(message);
    expect(readActive).not.toHaveBeenCalled();
  });

  it('falls back to the first provider when the setting cannot be read, so mail is not lost to a database blip', async () => {
    readActive.mockRejectedValue(new Error('db down'));
    const fetchMock = fetchOk();
    vi.stubGlobal('fetch', fetchMock);
    await sendEmail(message);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
  });

  it('counts as set up when a provider that can send has its key, whichever one staff chose', () => {
    expect(emailConfigured()).toBe(true);
    vi.stubEnv('RESEND_API_KEY', '');
    expect(emailConfigured()).toBe(false);
  });
});

describe('a new sending domain', () => {
  beforeEach(() => vi.stubEnv('NODE_ENV', 'test'));

  it('is registered with the provider staff chose', async () => {
    readActive.mockResolvedValue('fake');
    const { held } = await registerDomain('mail.example.test');
    expect(held.provider).toBe('fake');
    expect((getEmailProvider('fake') as InstanceType<typeof FakeEmailProvider>).domains).toBeDefined();
  });
});
