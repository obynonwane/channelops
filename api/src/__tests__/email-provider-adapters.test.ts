import { createHmac } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { createTransport, sendMail } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn().mockResolvedValue({ messageId: 'id-1' }),
}));
vi.mock('nodemailer', () => ({ default: { createTransport }, createTransport }));

import { createResendProvider } from '../services/email-providers/resend.js';
import { smtpProvider } from '../services/email-providers/smtp.js';
import { mailtrapProvider } from '../services/email-providers/mailtrap.js';
import { getEmailProvider, UnknownEmailProviderError } from '../services/email-providers/registry.js';
import { NotConfiguredError, UnreadableMessageError } from '../services/email-providers/provider.js';

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('RESEND_WEBHOOK_SECRET', 'secret');
  createTransport.mockReset().mockReturnValue({ sendMail });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const refusal = (status: number, message: string) => ({
  ok: false,
  status,
  text: async () => JSON.stringify({ message }),
});

describe('Resend adapter domains', () => {
  const answer = { ok: true, status: 200, json: async () => ({ id: 'dom_1', status: 'not_started', records: [] }) };
  const bodyOf = (fetchMock: ReturnType<typeof vi.fn>) =>
    JSON.parse((fetchMock.mock.calls[0]![1] as { body: string }).body) as Record<string, unknown>;

  it('asks for receiving as well as sending for a reply subdomain', async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer);
    await createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).domains!.register('replies.a.example', {
      receiving: true,
    });
    expect(bodyOf(fetchMock)).toEqual({
      name: 'replies.a.example',
      capabilities: { sending: 'enabled', receiving: 'enabled' },
    });
  });

  it('asks for nothing extra for an ordinary sending domain', async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer);
    await createResendProvider({ fetch: fetchMock as unknown as typeof fetch }).domains!.register('a.example');
    expect(bodyOf(fetchMock)).toEqual({ name: 'a.example' });
  });
});

describe('Resend adapter errors', () => {
  it('says the key is wrong only for a 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue(refusal(401, 'bad key'));
    const resend = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(resend.domains!.register('a.example')).rejects.toThrow(/key is not configured or is invalid/);
  });

  it('passes a 403 through with the provider’s own words, such as a domain limit', async () => {
    const fetchMock = vi.fn().mockResolvedValue(refusal(403, 'You have reached your domain limit'));
    const resend = createResendProvider({ fetch: fetchMock as unknown as typeof fetch });
    await expect(resend.domains!.register('a.example')).rejects.toThrow('You have reached your domain limit');
  });
});

describe('Resend adapter verify', () => {
  it('does not report a refused or failed request, because the status is read afterwards', async () => {
    const resend = createResendProvider({
      fetch: vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch,
    });
    await expect(resend.domains!.verify('dom_1')).resolves.toBeUndefined();
  });

  it('does report that no key is set', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const resend = createResendProvider({ fetch: vi.fn() as unknown as typeof fetch });
    await expect(resend.domains!.verify('dom_1')).rejects.toBeInstanceOf(NotConfiguredError);
  });
});

describe('Resend adapter checkKey', () => {
  it('accepts a key the provider accepts and refuses one it does not', async () => {
    const ok = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    expect(await createResendProvider({ fetch: ok as unknown as typeof fetch }).checkKey?.('re_own')).toBe(true);
    expect(ok.mock.calls[0]?.[1]).toMatchObject({ headers: { Authorization: 'Bearer re_own' } });
    const refused = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    expect(await createResendProvider({ fetch: refused as unknown as typeof fetch }).checkKey?.('bad')).toBe(false);
  });

  it('answers false when the request fails or the key is empty', async () => {
    const down = vi.fn().mockRejectedValue(new Error('network'));
    expect(await createResendProvider({ fetch: down as unknown as typeof fetch }).checkKey?.('re_own')).toBe(false);
    vi.stubEnv('RESEND_API_KEY', '');
    expect(await createResendProvider().checkKey?.('')).toBe(false);
  });
});

describe('Resend adapter events', () => {
  it('returns one event for every address a bounce names', async () => {
    const rawBody = JSON.stringify({
      type: 'email.bounced',
      data: { to: ['a@x.example', 'b@x.example'], bounce: { type: 'Permanent' } },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', 'secret').update(`id1.${timestamp}.${rawBody}`).digest('base64');
    const events = await createResendProvider().events!.parse({
      rawBody,
      headers: { 'svix-id': 'id1', 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` },
    });
    expect(events.map((e) => e.type === 'bounced' && e.address)).toEqual(['a@x.example', 'b@x.example']);
  });
});

describe('the local senders keep the headers and attachments they are given', () => {
  const message = {
    to: 'ada@example.com',
    from: 'news@acme.example',
    subject: 'Report',
    text: 'Hi',
    headers: { 'List-Unsubscribe': '<https://app.example/u/1>' },
    attachments: [{ filename: 'r.pdf', content: 'QUJD', contentType: 'application/pdf' }],
  };

  it('smtp', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'smtp');
    vi.stubEnv('DEV_SMTP_HOST', 'localhost');
    await smtpProvider.send(message);
    expect(sendMail.mock.calls[0]![0]).toMatchObject({
      headers: message.headers,
      attachments: [{ filename: 'r.pdf', content: 'QUJD', encoding: 'base64', contentType: 'application/pdf' }],
    });
  });

  it('mailtrap', async () => {
    vi.stubEnv('MAILTRAP_API_TOKEN', 't');
    vi.stubEnv('MAILTRAP_INBOX_ID', '1');
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ message_ids: ['m1'] }) });
    vi.stubGlobal('fetch', fetchMock);
    await mailtrapProvider.send(message);
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as { body: string }).body) as Record<string, unknown>;
    expect(body['headers']).toEqual(message.headers);
    expect(body['attachments']).toEqual([{ filename: 'r.pdf', content: 'QUJD', type: 'application/pdf' }]);
  });
});

describe('the fake provider', () => {
  it('is available in tests and development, and nowhere else', () => {
    vi.stubEnv('NODE_ENV', 'test');
    expect(getEmailProvider('fake').name).toBe('fake');
    vi.stubEnv('NODE_ENV', 'development');
    expect(getEmailProvider('fake').name).toBe('fake');
    for (const env of ['production', 'staging', '']) {
      vi.stubEnv('NODE_ENV', env);
      expect(() => getEmailProvider('fake')).toThrow(UnknownEmailProviderError);
    }
  });
});

describe('Resend received mail that is gone', () => {
  it('is unreadable for good when Resend answers 404, and a plain failure otherwise', async () => {
    const answer = (status: number) =>
      createResendProvider({ fetch: (async () => refusal(status, 'nope')) as unknown as typeof fetch });
    await expect(answer(404).inbound!.fetch('in-1')).rejects.toThrow(UnreadableMessageError);
    const other = await answer(500)
      .inbound!.fetch('in-1')
      .catch((e: unknown) => e);
    expect(other).toBeInstanceOf(Error);
    expect(other).not.toBeInstanceOf(UnreadableMessageError);
  });
});
