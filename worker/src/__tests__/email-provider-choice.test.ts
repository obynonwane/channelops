import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getEmailProvider, providerNameFor } from '../services/email-providers/registry.js';
import { FakeEmailProvider } from '../services/email-providers/fake.js';

const mockSetting = vi.fn();
vi.mock('../db/lib/system-settings.js', () => ({ getSystemSetting: (...a: unknown[]) => mockSetting(...a) }));

const { sendEmail } = await import('../services/mailer.js');

const fake = () => getEmailProvider('fake') as FakeEmailProvider;
const message = { to: 'a@example.com', subject: 's', text: 't', plain: true };

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('EMAIL_PROVIDER', '');
  mockSetting.mockResolvedValue('resend');
  fake().sent.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('which provider sends from the worker', () => {
  it('follows the same rule as the api: forced, then the active setting in production, then local senders', () => {
    expect(providerNameFor({ EMAIL_PROVIDER: 'mailpit' })).toBe('smtp');
    expect(providerNameFor({ EMAIL_PROVIDER: 'fake', NODE_ENV: 'test' })).toBe('fake');
    expect(providerNameFor({ NODE_ENV: 'production' })).toBe('resend');
    expect(providerNameFor({ NODE_ENV: 'production' }, 'fake')).toBe('fake');
    expect(providerNameFor({ NODE_ENV: 'test' })).toBe('mailtrap');
    expect(providerNameFor({ NODE_ENV: 'development' })).toBe('smtp');
  });

  it('does not accept the in-memory provider in production', () => {
    expect(() => getEmailProvider('fake')).not.toThrow();
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => getEmailProvider('fake')).toThrow();
  });

  it('sends through the provider that holds the sending domain, not the active one, in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const logged = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await sendEmail(message, { provider: 'mailtrap' })).toBe('dev-stdout');
    expect(fetchMock).not.toHaveBeenCalled();
    logged.mockRestore();
    expect(mockSetting).not.toHaveBeenCalled();
  });

  it('lets EMAIL_PROVIDER force a provider over the one that holds the domain', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'fake');
    await sendEmail(message, { provider: 'resend' });
    expect(fake().sent).toHaveLength(1);
  });

  it('sends with a customer key through resend whatever provider was named', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });
    vi.stubGlobal('fetch', fetchMock);
    await sendEmail(message, { provider: 'mailtrap', apiKey: 're_customer' });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
    expect((fetchMock.mock.calls[0]![1] as { headers: Record<string, string> }).headers['Authorization']).toBe(
      'Bearer re_customer',
    );
  });

  it('sends platform mail through the active provider set by staff in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    mockSetting.mockResolvedValue('nope');
    await expect(sendEmail(message)).rejects.toThrow(/nope/);
    expect(mockSetting).toHaveBeenCalledWith('active_email_provider');
  });

  it('does not read the setting when EMAIL_PROVIDER forces a provider', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('EMAIL_PROVIDER', 'resend');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) }));
    vi.stubEnv('RESEND_API_KEY', 're_platform');
    await sendEmail(message);
    expect(mockSetting).not.toHaveBeenCalled();
  });

  it('does not read the setting outside production', async () => {
    await sendEmail(message);
    expect(mockSetting).not.toHaveBeenCalled();
  });
});
