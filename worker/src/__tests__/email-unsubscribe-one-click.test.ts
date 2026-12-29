/** The List-Unsubscribe header points at the API with a signed token, and the visible link carries the same token. */
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', () => ({ linkClicks: {} }));
const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn().mockResolvedValue('msg-id') }));
vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));
vi.mock('../lib/get-org-credentials.js', () => ({ getOrgCredential: vi.fn().mockResolvedValue(null) }));

import { sendEmailMessage } from '../senders/email.js';

const SECRET = 'a-test-secret-of-at-least-32-chars!!';
const ORG = '7b9c1d0e-1111-4222-8333-444455556666';

const send = async (to: string) => {
  await sendEmailMessage(
    'noreply@example.com',
    'Acme',
    to,
    { title: 'T', text: 'Hello' },
    { orgFromName: null, orgId: ORG, branding: { displayName: 'Acme', logoUrl: null } },
  );
  return mockSendEmail.mock.calls[0]![0] as { html: string; text: string; headers: Record<string, string> };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('BETTER_AUTH_SECRET', SECRET);
  vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
  vi.stubEnv('APP_URL', 'https://api.example.com');
});

describe('the unsubscribe links of an email', () => {
  it('names an API address in the header and asks for a one-click post', async () => {
    const mail = await send('Partner@External.com');
    expect(mail.headers['List-Unsubscribe']).toMatch(/^<https:\/\/api\.example\.com\/api\/unsubscribe\/[\w.-]+>$/);
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('signs the address and the organisation with the shared secret', async () => {
    const mail = await send('partner@external.com');
    const token = /unsubscribe\/([\w.-]+)>/.exec(mail.headers['List-Unsubscribe']!)![1]!;
    const [payload, signature] = token.split('.');
    expect(Buffer.from(payload!, 'base64url').toString()).toBe(`partner@external.com:${ORG}`);
    expect(signature).toBe(createHmac('sha256', SECRET).update(`unsubscribe:${payload}`).digest('base64url'));
  });

  it('puts the same token on the page link in the body', async () => {
    const mail = await send('partner@external.com');
    const token = /unsubscribe\/([\w.-]+)>/.exec(mail.headers['List-Unsubscribe']!)![1]!;
    expect(mail.text).toContain(`https://app.example.com/unsubscribe/${token}`);
  });

  it('is not made without the secret, so an unsigned link is never sent', async () => {
    vi.stubEnv('BETTER_AUTH_SECRET', '');
    await expect(send('partner@external.com')).rejects.toThrow('BETTER_AUTH_SECRET');
  });
});
