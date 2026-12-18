import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { createTransport, sendMail } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn().mockResolvedValue({ messageId: 'id-1' }),
}));
vi.mock('nodemailer', () => ({ default: { createTransport }, createTransport }));

import { emailConfigured, sendEmail } from '../services/mailer.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  createTransport.mockReset().mockReturnValue({ sendMail });
  vi.stubEnv('EMAIL_PROVIDER', 'smtp');
  vi.stubEnv('DEV_SMTP_HOST', 'localhost');
  vi.stubEnv('DEV_SMTP_PORT', '1025');
  vi.stubEnv('DEV_SMTP_USERNAME', '');
  vi.stubEnv('DEV_SMTP_PASSWORD', '');
});

describe('development email goes to Mailpit', () => {
  it('defaults to Mailpit on localhost:1025 outside production and test', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('DEV_SMTP_USERNAME', '');
    vi.stubEnv('DEV_SMTP_PASSWORD', '');
    delete process.env['DEV_SMTP_HOST'];
    delete process.env['DEV_SMTP_PORT'];
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    const options = createTransport.mock.calls[0]![0] as Record<string, unknown>;
    expect(options['host']).toBe('localhost');
    expect(options['port']).toBe(1025);
    expect(options).not.toHaveProperty('auth');
  });
});

describe('empty settings, as copied from .env.example', () => {
  it('treats an empty host and port as unset and sends to Mailpit', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('DEV_SMTP_HOST', '');
    vi.stubEnv('DEV_SMTP_PORT', '');
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    const options = createTransport.mock.calls[0]![0] as Record<string, unknown>;
    expect(options['host']).toBe('localhost');
    expect(options['port']).toBe(1025);
  });

  it('does not use SMTP in tests when no host is set', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('DEV_SMTP_HOST', '');
    vi.stubEnv('MAILTRAP_API_TOKEN', '');
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('keeps Mailtrap REST in development when only its token is set', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('DEV_SMTP_HOST', '');
    vi.stubEnv('MAILTRAP_API_TOKEN', 'token');
    vi.stubEnv('MAILTRAP_INBOX_ID', '1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message_ids: ['m1'] }) }));
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('logs to the console when the default Mailpit is not running', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('DEV_SMTP_HOST', '');
    sendMail.mockRejectedValueOnce(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await expect(sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).resolves.toBe('dev-stdout');
    log.mockRestore();
  });
});

describe('EMAIL_PROVIDER=mailpit overrides', () => {
  beforeEach(() => vi.stubEnv('EMAIL_PROVIDER', 'mailpit'));

  it('uses MAILPIT_SMTP_HOST and MAILPIT_SMTP_PORT when set', async () => {
    vi.stubEnv('MAILPIT_SMTP_HOST', 'mailpit');
    vi.stubEnv('MAILPIT_SMTP_PORT', '2025');
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    const options = createTransport.mock.calls[0]![0] as Record<string, unknown>;
    expect(options['host']).toBe('mailpit');
    expect(options['port']).toBe(2025);
  });

  it('refuses a port that is not a number', async () => {
    vi.stubEnv('MAILPIT_SMTP_PORT', 'abc');
    await expect(sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).rejects.toThrow(/not a valid port/);
  });

  it('does not hide a refused connection to a Mailpit that was named explicitly', async () => {
    vi.stubEnv('MAILPIT_SMTP_HOST', 'mailpit');
    sendMail.mockRejectedValueOnce(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    await expect(sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).rejects.toThrow('refused');
  });

  it('logs to the console when the default local Mailpit refuses', async () => {
    sendMail.mockRejectedValueOnce(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await expect(sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).resolves.toBe('dev-stdout');
    log.mockRestore();
  });
});

describe('EMAIL_PROVIDER=mailpit', () => {
  it('ignores DEV_SMTP_* settings left over from Mailtrap', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'mailpit');
    vi.stubEnv('DEV_SMTP_HOST', 'sandbox.smtp.mailtrap.io');
    vi.stubEnv('DEV_SMTP_PORT', '2525');
    vi.stubEnv('DEV_SMTP_USERNAME', 'u');
    vi.stubEnv('DEV_SMTP_PASSWORD', 'p');
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    const options = createTransport.mock.calls[0]![0] as Record<string, unknown>;
    expect(options['host']).toBe('localhost');
    expect(options['port']).toBe(1025);
    expect(options).not.toHaveProperty('auth');
  });

  it('sends to Mailpit even when NODE_ENV is test', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('EMAIL_PROVIDER', 'mailpit');
    vi.stubEnv('DEV_SMTP_HOST', '');
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    expect((createTransport.mock.calls[0]![0] as Record<string, unknown>)['port']).toBe(1025);
  });
});

describe('emailConfigured', () => {
  it.each([
    ['resend', '', false],
    ['resend', 'key', true],
    ['mailpit', '', true],
    ['smtp', '', true],
    ['mailtrap', '', true],
  ])('with EMAIL_PROVIDER=%s and key "%s" is %s', (provider, key, expected) => {
    vi.stubEnv('EMAIL_PROVIDER', provider);
    vi.stubEnv('RESEND_API_KEY', key);
    expect(emailConfigured()).toBe(expected);
  });

  it('is true outside production without a Resend key, and false in production without one', () => {
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('NODE_ENV', 'development');
    expect(emailConfigured()).toBe(true);
    vi.stubEnv('NODE_ENV', 'production');
    expect(emailConfigured()).toBe(false);
  });
});

describe('SMTP transport for a capture server such as Mailpit', () => {
  it('sends without credentials when none are set', async () => {
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    const options = createTransport.mock.calls[0]![0] as Record<string, unknown>;
    expect(options['host']).toBe('localhost');
    expect(options['port']).toBe(1025);
    expect(options).not.toHaveProperty('auth');
  });

  it('sends with credentials when both are set', async () => {
    vi.stubEnv('DEV_SMTP_USERNAME', 'u');
    vi.stubEnv('DEV_SMTP_PASSWORD', 'p');
    await sendEmail({ to: 'a@example.com', subject: 's', text: 't' });
    expect((createTransport.mock.calls[0]![0] as Record<string, unknown>)['auth']).toEqual({ user: 'u', pass: 'p' });
  });

  it('refuses a username without a password', async () => {
    vi.stubEnv('DEV_SMTP_USERNAME', 'u');
    await expect(sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).rejects.toThrow(/together/);
  });
});
