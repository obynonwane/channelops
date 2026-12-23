import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);
vi.stubEnv('TELEGRAM_BOT_TOKEN', 'shared-token');

const { setTelegramBotPicture, setTelegramBotBranding } = await import('../services/telegram-connector.js');

beforeEach(() => mockFetch.mockReset());

describe('setTelegramBotPicture', () => {
  it('sends the JPG to setMyProfilePhoto with the bot token as a multipart upload', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: true, result: true }) });
    await setTelegramBotPicture(Buffer.from('jpgbytes'), 'own-token');
    const [url, init] = mockFetch.mock.calls[0] as [string, { method: string; body: FormData }];
    expect(url).toBe('https://api.telegram.org/botown-token/setMyProfilePhoto');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body.get('photo')))).toEqual({ type: 'static', photo: 'attach://logo' });
    expect(init.body.get('logo')).toBeInstanceOf(Blob);
  });

  it('throws when Telegram refuses, without putting the token in the message', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: false, description: 'PHOTO_INVALID' }) });
    await expect(setTelegramBotPicture(Buffer.from('x'), 'secret-token-123')).rejects.toThrow('PHOTO_INVALID');
    await setTelegramBotPicture(Buffer.from('x'), 'secret-token-123').catch((e: Error) =>
      expect(e.message).not.toContain('secret-token-123'),
    );
  });

  it('throws when the network call fails', async () => {
    mockFetch.mockImplementation(async (url: unknown) => {
      if (typeof url === 'string' && url.includes('setMyProfilePhoto')) throw new Error('network down');
      return { json: async () => ({}) };
    });
    const err = await setTelegramBotPicture(Buffer.from('x'), 't').catch((e: unknown) => e);
    expect((err as Error).message).toBe('network down');
  });
});

describe('setTelegramBotBranding', () => {
  it('stops at the first refusal so Telegram is not left half changed', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: false, description: 'Too Many Requests' }) });
    await expect(setTelegramBotBranding('Acme', 'Hello', 'own-token')).rejects.toThrow('Too Many Requests');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('sends the name and About text to the bot', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: true, result: true }) });
    await setTelegramBotBranding('Acme', 'Hello', 'own-token');
    const urls = mockFetch.mock.calls.map((c) => String(c[0]));
    expect(urls).toEqual(
      expect.arrayContaining([
        'https://api.telegram.org/botown-token/setMyName',
        'https://api.telegram.org/botown-token/setMyShortDescription',
      ]),
    );
  });

  it('throws when Telegram refuses either one, so the page does not say Saved', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: false, description: 'Unauthorized' }) });
    await expect(setTelegramBotBranding('Acme', 'Hello', 'own-token')).rejects.toThrow('Unauthorized');
  });
});
