import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db/index.js', () => ({ decryptSecret: (s: string) => s.replace(/^enc:/, '') }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { sendWhatsAppMediaMessage } from '../senders/whatsapp.js';

describe('sendWhatsAppMediaMessage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: 'm' }] }) });
  });

  it('sends a picture as an image and anything else as a document', async () => {
    await sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 'enc:t', to: '1', url: 'https://x.test/a.PNG' });
    await sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 'enc:t', to: '1', url: 'https://x.test/a.pdf' });
    const types = mockFetch.mock.calls.map(
      (c) => (JSON.parse(String((c[1] as RequestInit).body)) as { type: string }).type,
    );
    expect(types).toEqual(['image', 'document']);
  });

  it('sends the decrypted token, not the stored one', async () => {
    await sendWhatsAppMediaMessage({
      phoneNumberId: 'pn-1',
      token: 'enc:secret',
      to: '1',
      url: 'https://x.test/a.pdf',
    });
    const headers = (mockFetch.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer secret');
  });

  it('does not throw when the request fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockRejectedValue(new Error('network'));
    await expect(
      sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 'enc:t', to: '1', url: 'https://x.test/a.pdf' }),
    ).resolves.toBeUndefined();
  });

  it('does not throw when Meta refuses it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { code: 100, message: 'x' } }) });
    await expect(
      sendWhatsAppMediaMessage({ phoneNumberId: 'pn-1', token: 'enc:t', to: '1', url: 'https://x.test/a.pdf' }),
    ).resolves.toBeUndefined();
  });
});
