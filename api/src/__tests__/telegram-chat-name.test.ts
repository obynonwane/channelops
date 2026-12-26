import { describe, it, expect, vi, beforeEach } from 'vitest';

const { botTokenFor, telegramBotOfOrg, checkChats } = vi.hoisted(() => ({
  botTokenFor: vi.fn(),
  telegramBotOfOrg: vi.fn(),
  checkChats: vi.fn(),
}));
vi.mock('../services/telegram-bot-choice.js', () => ({ botTokenFor, telegramBotOfOrg }));
vi.mock('../services/telegram-bring-bot.js', () => ({ checkChats }));

const { lookUpChatName } = await import('../services/telegram-chat-name.js');
const db = {} as never;

beforeEach(() => {
  vi.resetAllMocks();
  botTokenFor.mockResolvedValue('1:TOKEN');
  telegramBotOfOrg.mockResolvedValue({ connectionId: 'c1', username: 'b' });
});

describe('lookUpChatName', () => {
  it('returns the title Telegram gives the chat, asked with the organisation bot token', async () => {
    checkChats.mockResolvedValue([{ chatId: '-1001', ok: true, name: 'Validators' }]);
    const out = await lookUpChatName(db, 'org-1', { chatId: '-1001' });
    expect(out).toEqual({ ok: true, chat: { chatId: '-1001', ok: true, name: 'Validators' } });
    expect(checkChats).toHaveBeenCalledWith('org-1', '1:TOKEN', [{ chatId: '-1001' }]);
  });

  it('passes the reason on when the bot cannot post there', async () => {
    checkChats.mockResolvedValue([{ chatId: '-1', ok: false, name: '-1', reason: 'The bot is not in that chat yet.' }]);
    const out = await lookUpChatName(db, 'org-1', { chatId: '-1' });
    expect(out).toMatchObject({ ok: true, chat: { ok: false, reason: 'The bot is not in that chat yet.' } });
  });

  it('says so when the chosen bot is not one of the organisation', async () => {
    telegramBotOfOrg.mockResolvedValue(null);
    const out = await lookUpChatName(db, 'org-1', { chatId: '-1', connectionId: 'other' });
    expect(out).toEqual({ ok: false, status: 404, error: 'We could not find that bot.' });
    expect(checkChats).not.toHaveBeenCalled();
  });

  it('says so when no bot token is available', async () => {
    botTokenFor.mockRejectedValue(new Error('none'));
    const out = await lookUpChatName(db, 'org-1', { chatId: '-1' });
    expect(out).toEqual({ ok: false, status: 503, error: 'Telegram bot is not configured on this server.' });
  });
});
