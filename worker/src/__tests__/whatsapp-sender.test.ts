import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendWhatsAppMessage, sendWhatsAppTemplate, WhatsAppSendError } from '../senders/whatsapp.js';

function successResponse(messageId = 'wamid.ABC') {
  return {
    ok: true,
    json: async () => ({ messages: [{ id: messageId }] }),
  };
}

describe('WhatsApp sender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(successResponse());
  });

  it('sends to Meta Cloud API and returns messageId', async () => {
    const result = await sendWhatsAppMessage('enc:TOKEN', 'PH1', '+447700900000', { title: 'Hi', text: 'Body' });
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('PH1/messages');
    expect(result.messageId).toBe('wamid.ABC');
  });

  it('uses Bearer authorization with decrypted token', async () => {
    await sendWhatsAppMessage('enc:MYTOKEN', 'PH1', '+1234', { title: '', text: 'Hello' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer MYTOKEN');
  });

  it('sends as WhatsApp text message type', async () => {
    await sendWhatsAppMessage('enc:TOK', 'PH1', '+1234', { title: '', text: 'Hello' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body['messaging_product']).toBe('whatsapp');
    expect(body['type']).toBe('text');
  });

  it('wraps title in WhatsApp bold (*) syntax', async () => {
    await sendWhatsAppMessage('enc:TOK', 'PH1', '+1234', { title: 'Q4 Update', text: 'Body' });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: { body: string } };
    expect(body.text.body).toContain('*Q4 Update*');
  });

  it('prefixes org name in brackets when provided', async () => {
    await sendWhatsAppMessage('enc:TOK', 'PH1', '+1234', { title: '', text: 'Hi' }, 'Acme Corp');
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: { body: string } };
    expect(body.text.body).toContain('[Acme Corp]');
  });

  it('includes extra attachment URLs in the text body', async () => {
    await sendWhatsAppMessage('enc:TOK', 'PH1', '+1234', {
      title: '',
      text: 'Files',
      attachmentUrls: ['https://r2.example.com/file1.pdf', 'https://r2.example.com/file2.pdf'],
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: { body: string } };
    // First attachment is primary (sent separately by processor); extras appear in text
    expect(body.text.body).toContain('file2.pdf');
  });

  it('throws the plain reason for Meta’s code, not Meta’s own text', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 131026, message: 'Message undeliverable raw text' } }),
    });
    const err = await sendWhatsAppMessage('enc:TOK', 'PH1', 'BADNUM', { title: '', text: 'Hi' }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(WhatsAppSendError);
    expect((err as WhatsAppSendError).message).toBe('This number cannot receive WhatsApp messages.');
    expect((err as WhatsAppSendError).code).toBe(131026);
  });

  it('uses the version from WHATSAPP_GRAPH_VERSION', async () => {
    vi.stubEnv('WHATSAPP_GRAPH_VERSION', 'v30.0');
    await sendWhatsAppMessage('enc:TOK', 'PH1', '+1234', { title: '', text: 'Hi' });
    expect((mockFetch.mock.calls[0] as [string])[0]).toBe('https://graph.facebook.com/v30.0/PH1/messages');
    vi.unstubAllEnvs();
  });
});

describe('WhatsApp notice template sender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue(successResponse('wamid.T'));
  });

  it('sends the template with the sender and the title as its two variables, with the decrypted token', async () => {
    const r = await sendWhatsAppTemplate('enc:MYTOKEN', 'PH1', '+1234', {
      name: 'channelops_announcement_notice',
      language: 'en_US',
      sender: 'Acme',
      title: 'Quarterly update',
    });
    expect(r.messageId).toBe('wamid.T');
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer MYTOKEN');
    const body = JSON.parse(init.body as string) as {
      type: string;
      template: {
        name: string;
        language: { code: string };
        components: Array<{ parameters: Array<{ text: string }> }>;
      };
    };
    expect(body.type).toBe('template');
    expect(body.template.name).toBe('channelops_announcement_notice');
    expect(body.template.language.code).toBe('en_US');
    expect(body.template.components[0]!.parameters.map((p) => p.text)).toEqual(['Acme', 'Quarterly update']);
  });

  it('throws a plain reason when the template is not approved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: { code: 132001 } }) });
    await expect(
      sendWhatsAppTemplate('enc:T', 'PH1', '+1', { name: 'x', language: 'en_US', sender: 'A', title: 'T' }),
    ).rejects.toThrow('not approved');
  });
});
