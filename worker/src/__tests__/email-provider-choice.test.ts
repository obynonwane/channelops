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

  it('sends through the provider named for the send (the provider that holds the domain)', async () => {
    await sendEmail(message, { provider: 'fake' });
    expect(fake().sent).toHaveLength(1);
  });

  it('sends with a customer key through resend whatever provider was named', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'm1' }) });
    vi.stubGlobal('fetch', fetchMock);
    await sendEmail(message, { provider: 'fake', apiKey: 're_customer' });
    expect(fake().sent).toHaveLength(0);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
    expect((fetchMock.mock.calls[0]![1] as { headers: Record<string, string> }).headers['Authorization']).toBe(
      'Bearer re_customer',
    );
  });

  it('sends platform mail through the active provider set by staff when production has no forced provider', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('EMAIL_FROM', 'noreply@platform.example');
    mockSetting.mockResolvedValue('nope');
    await expect(sendEmail(message)).rejects.toThrow(/nope/);
    expect(mockSetting).toHaveBeenCalledWith('active_email_provider');
  });

  it('does not read the setting outside production', async () => {
    await sendEmail(message, { provider: 'fake' });
    expect(mockSetting).not.toHaveBeenCalled();
  });
});
