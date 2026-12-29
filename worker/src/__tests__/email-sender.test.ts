import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock mailer (Resend client)
const { mockSendEmail } = vi.hoisted(() => ({
  mockSendEmail: vi.fn().mockResolvedValue('resend-msg-id'),
}));
/** The sender calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', () => ({
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));

vi.mock('../lib/get-org-credentials.js', () => ({
  getOrgCredential: vi.fn().mockResolvedValue(null),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendEmailMessage } from '../senders/email.js';

const BASE_BRANDING = { displayName: 'Acme Corp', logoUrl: null };
const BASE_PAYLOAD = { title: 'Q4 Update', text: 'Hello partners.' };

describe('Email sender', () => {
  beforeEach(() => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'a-test-secret-of-at-least-32-chars!!');
    vi.clearAllMocks();
    vi.stubEnv('APP_URL', 'https://app.example.com');
  });

  it('sends an email and returns messageId from mailer', async () => {
    const result = await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: BASE_BRANDING,
    });
    expect(mockSendEmail).toHaveBeenCalledOnce();
    expect(result.messageId).toBe('resend-msg-id');
  });

  it('names the organisation as the tenant only when the sending domain is held at a provider', async () => {
    const ctx = { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING };
    await sendEmailMessage('news@acme.example', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      ...ctx,
      provider: 'ses',
    });
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, ctx);
    expect(mockSendEmail.mock.calls[0]![1]).toMatchObject({ provider: 'ses', tenant: 'org-1' });
    expect(mockSendEmail.mock.calls[1]![1]).not.toHaveProperty('tenant');
  });

  it('sends the reply address when one was made, and none otherwise', async () => {
    const ctx = { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING };
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      ...ctx,
      replyTo: 'r+tok@inbound.acme.test',
    });
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, ctx);
    expect(mockSendEmail.mock.calls[0]![0]).toMatchObject({ replyTo: 'r+tok@inbound.acme.test' });
    expect(mockSendEmail.mock.calls[1]![0]).not.toHaveProperty('replyTo');
  });

  it('uses subject from payload.subject when provided', async () => {
    await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { ...BASE_PAYLOAD, subject: 'Custom Subject' },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['subject']).toBe('Custom Subject');
  });

  it('falls back to payload.title as subject when no subject given', async () => {
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: BASE_BRANDING,
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['subject']).toBe('Q4 Update');
  });

  it('uses orgFromName as fromName when provided', async () => {
    await sendEmailMessage('noreply@example.com', 'Fallback Name', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: 'Acme Org',
      orgId: 'org-1',
      branding: BASE_BRANDING,
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['fromName']).toBe('Acme Org');
  });

  it('renders HTML body containing the message text', async () => {
    await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { title: 'Title', text: 'The body text' },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['html']).toContain('The body text');
  });

  it('includes unsubscribe URL in HTML and text', async () => {
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: BASE_BRANDING,
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['html']).toContain('unsubscribe');
    expect(args['text']).toContain('unsubscribe');
  });

  it('adds List-Unsubscribe headers', async () => {
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: BASE_BRANDING,
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    const headers = args['headers'] as Record<string, string>;
    expect(headers['List-Unsubscribe']).toBeDefined();
  });

  it('injects ack link in text body when ackToken is provided', async () => {
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: BASE_BRANDING,
      ackToken: 'my-ack-token',
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['text']).toContain('my-ack-token');
    expect(args['text']).toContain('/ack/');
  });

  it('renders org displayName in HTML header', async () => {
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: { displayName: 'SpecialCorp', logoUrl: null },
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['html']).toContain('SpecialCorp');
  });

  it('renders logo img tag when logoUrl is set', async () => {
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', BASE_PAYLOAD, {
      orgFromName: null,
      orgId: 'org-1',
      branding: { displayName: 'Corp', logoUrl: 'https://cdn.example.com/logo.png' },
    });
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(args['html']).toContain('https://cdn.example.com/logo.png');
    expect(args['html']).toContain('<img');
  });

  it('downloads and attaches files when attachmentUrls provided', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Buffer.from('pdf-bytes').buffer,
      headers: { get: () => 'application/pdf' },
    });

    await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { ...BASE_PAYLOAD, attachmentUrls: ['https://r2.example.com/report.pdf'] },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    const args = mockSendEmail.mock.calls[0]![0] as Record<string, unknown>;
    const attachments = args['attachments'] as Array<{ filename: string }>;
    expect(attachments).toBeDefined();
    expect(attachments[0]!.filename).toBe('report.pdf');
  });

  it('still sends when attachment fetch fails', async () => {
    mockFetch.mockRejectedValue(new Error('timeout'));
    const result = await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { ...BASE_PAYLOAD, attachmentUrls: ['https://r2.example.com/broken.pdf'] },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    expect(result.messageId).toBe('resend-msg-id');
  });

  it('says which attachment did not arrive, by file name only', async () => {
    mockFetch.mockRejectedValue(new Error('timeout'));
    const result = await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { ...BASE_PAYLOAD, attachmentUrls: ['https://r2.example.com/a/broken.pdf?sig=secret'] },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    expect(result.note).toBe('Sent, but 1 of 1 attachment did not arrive: broken.pdf.');
  });

  it('counts a refused download as not arrived and gives no note when every file arrived', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({
      ok: true,
      arrayBuffer: async () => Buffer.from('x').buffer,
      headers: { get: () => 'application/pdf' },
    });
    const urls = ['https://r2.example.com/gone.pdf', 'https://r2.example.com/ok.pdf'];
    const partial = await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { ...BASE_PAYLOAD, attachmentUrls: urls },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    expect(partial.note).toBe('Sent, but 1 of 2 attachments did not arrive: gone.pdf.');

    mockFetch.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Buffer.from('x').buffer,
      headers: { get: () => 'application/pdf' },
    });
    const whole = await sendEmailMessage(
      'noreply@example.com',
      'Acme',
      'partner@external.com',
      { ...BASE_PAYLOAD, attachmentUrls: urls },
      { orgFromName: null, orgId: 'org-1', branding: BASE_BRANDING },
    );
    expect(whole.note).toBeUndefined();
  });

  it('throws when mailer rejects', async () => {
    mockSendEmail.mockRejectedValue(new Error('Resend API error'));
    await expect(
      sendEmailMessage('noreply@example.com', 'Acme', 'bad@nowhere', BASE_PAYLOAD, {
        orgFromName: null,
        orgId: 'org-1',
        branding: BASE_BRANDING,
      }),
    ).rejects.toThrow('Resend API error');
  });
});

describe('Email sender layout', () => {
  beforeEach(() => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'a-test-secret-of-at-least-32-chars!!');
    mockSendEmail.mockResolvedValue('resend-msg-id');
    vi.stubEnv('APP_URL', 'https://app.example.com');
  });

  const send = async (payload: { title: string; text: string }, ctx: object = {}) => {
    mockSendEmail.mockClear();
    await sendEmailMessage('noreply@example.com', 'Acme', 'partner@external.com', payload, {
      orgFromName: null,
      orgId: 'org-1',
      branding: BASE_BRANDING,
      ...ctx,
    });
    return (mockSendEmail.mock.calls[0]![0] as { html: string }).html;
  };

  it('shows a confirm button and an extension link when a confirmation is asked for', async () => {
    const html = await send(BASE_PAYLOAD, { ackToken: 'tok123' });
    expect(html).toContain("Confirm you've seen this");
    expect(html).toContain('/ack/tok123');
    expect(html).toContain('/ack/extend?token=tok123');
  });

  it('shows no confirm button when no confirmation is asked for', async () => {
    expect(await send(BASE_PAYLOAD)).not.toContain('/ack/');
  });

  it('turns web addresses in the message into links', async () => {
    const html = await send({ title: 'T', text: 'Read https://example.com/page now' });
    expect(html).toContain('<a href="https://example.com/page"');
  });

  it('keeps the organisation in the footer, not the ChannelOps dashboard link', async () => {
    const html = await send(BASE_PAYLOAD);
    expect(html).toContain('You received this message from Acme Corp.');
    expect(html).toContain('Unsubscribe');
    expect(html).not.toContain('Open Acme Corp');
  });

  it('leaves the logo and name row out when the organisation turned its brand off', async () => {
    const html = await send(BASE_PAYLOAD, {
      brandedReach: { showLogoInEmail: false, showBrandInEmail: false, customEmailFooter: null },
    });
    expect(html).not.toContain('<img');
  });
});
