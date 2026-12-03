import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { telegramBotToken, connectionToken } from '../lib/telegram-token.js';
import { sendTelegramMessage } from '../senders/telegram.js';

describe('telegramBotToken', () => {
  it("reads the token a bot of the organisation's own is saved under", () => {
    expect(telegramBotToken({ token: 'enc:own' })).toBe('enc:own');
  });

  it('still reads connections saved as customBotToken', () => {
    expect(telegramBotToken({ sharedBot: false, customBotToken: 'enc:legacy' })).toBe('enc:legacy');
  });

  it('prefers token over customBotToken', () => {
    expect(telegramBotToken({ token: 'enc:new', customBotToken: 'enc:old' })).toBe('enc:new');
  });

  it('returns undefined for the shared bot, an empty value or no meta', () => {
    expect(telegramBotToken({ sharedBot: true })).toBeUndefined();
    expect(telegramBotToken({ token: '' })).toBeUndefined();
    expect(telegramBotToken(null)).toBeUndefined();
  });
});

describe('connectionToken', () => {
  it('only Telegram falls back to customBotToken', () => {
    expect(connectionToken('telegram', { customBotToken: 'enc:legacy' })).toBe('enc:legacy');
    expect(connectionToken('slack', { customBotToken: 'enc:legacy' })).toBeUndefined();
    expect(connectionToken('slack', { token: 'enc:slack' })).toBe('enc:slack');
  });
});

describe("sending through a bot of the organisation's own", () => {
  beforeEach(() => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'SHARED_TOKEN');
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 7 } }),
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('sends with the saved token, not the shared bot', async () => {
    const token = connectionToken('telegram', { sharedBot: false, customBotToken: 'enc:OWN_TOKEN' });
    await sendTelegramMessage(token, '-100999', { title: '', text: 'Hello' });
    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toContain('botOWN_TOKEN/sendMessage');
    expect(url).not.toContain('SHARED_TOKEN');
  });

  it('the shared bot connection has no saved token and uses the server one', async () => {
    const token = connectionToken('telegram', { sharedBot: true });
    await sendTelegramMessage(token, '-100999', { title: '', text: 'Hello' });
    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toContain('botSHARED_TOKEN/sendMessage');
  });
});
