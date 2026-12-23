import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);
vi.stubEnv('TELEGRAM_BOT_TOKEN', 'shared-token');

const { setTelegramBotPicture } = await import('../services/telegram-connector.js');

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
