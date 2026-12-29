import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({ linkClicks: {} }));
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));
const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn().mockResolvedValue('msg-id') }));
vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));
vi.mock('../lib/get-org-credentials.js', () => ({ getOrgCredential: vi.fn().mockResolvedValue(null) }));

import { trackLinks } from '../lib/link-tracking.js';
import { sendEmailMessage } from '../senders/email.js';

const db: Record<string, unknown> = {
  query: { linkClicks: { findFirst: vi.fn().mockResolvedValue(undefined) } },
  insert: () => ({ values: vi.fn().mockResolvedValue([]) }),
  execute: vi.fn().mockResolvedValue([]),
  transaction: (fn: (tx: unknown) => unknown) => fn(db),
};
const track = (text: string) =>
  trackLinks(db as unknown as Parameters<typeof trackLinks>[0], { announcementId: 'a1', channelId: 'c1' }, text);

const sendHtml = async () => {
  await sendEmailMessage(
    'noreply@example.com',
    'Acme',
    'partner@external.com',
    { title: 'T', text: 'Hello' },
    { orgFromName: null, orgId: 'org-1', branding: { displayName: 'Acme', logoUrl: null }, ackToken: 'tok1' },
  );
  return (mockSendEmail.mock.calls[0]![0] as { html: string }).html;
};

beforeEach(() => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'a-test-secret-of-at-least-32-chars!!');
  vi.clearAllMocks();
  vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
});

describe('links built from the API address', () => {
  it('tracked links start with APP_URL, not the web address', async () => {
    vi.stubEnv('APP_URL', 'https://api.example.com/');
    expect(await track('see https://a.example.com/x')).toMatch(/^see https:\/\/api\.example\.com\/c\/[\w-]+$/);
  });

  it('falls back to the web address when APP_URL is not set', async () => {
    vi.stubEnv('APP_URL', '');
    expect(await track('see https://a.example.com/x')).toMatch(/^see https:\/\/app\.example\.com\/c\//);
  });

  it('email confirm and extension links use the API address', async () => {
    vi.stubEnv('APP_URL', 'https://api.example.com');
    const html = await sendHtml();
    expect(html).toContain('https://api.example.com/ack/tok1');
    expect(html).toContain('https://api.example.com/ack/extend?token=tok1');
    expect(html).not.toContain('https://app.example.com/ack/');
  });

  it('the unsubscribe link stays on the web address', async () => {
    vi.stubEnv('APP_URL', 'https://api.example.com');
    const html = await sendHtml();
    expect(html).toContain('https://app.example.com/unsubscribe/');
    expect(html).not.toContain('https://api.example.com/unsubscribe');
  });
});
