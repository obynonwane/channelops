import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendWhatsAppMessage } from '../senders/whatsapp.js';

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
      attachmentUrls: [
        'https://r2.example.com/file1.pdf',
        'https://r2.example.com/file2.pdf',
      ],
    });
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as { text: { body: string } };
    // First attachment is primary (sent separately by processor); extras appear in text
    expect(body.text.body).toContain('file2.pdf');
  });

  it('throws with error message on API failure', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: { message: 'Invalid phone number' } }),
    });
    await expect(
      sendWhatsAppMessage('enc:TOK', 'PH1', 'BADNUM', { title: '', text: 'Hi' })
    ).rejects.toThrow('Invalid phone number');
  });
});
