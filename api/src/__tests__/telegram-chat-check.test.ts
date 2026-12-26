import { describe, it, expect } from 'vitest';
import { checkBotCanPost } from '../services/telegram-chat-check.js';

type Reply = Record<string, unknown>;
const TOKEN = '555:fake';

function telegram(replies: { getChat?: Reply; getChatMember?: Reply }) {
  const calls: string[] = [];
  const ask = async (method: string): Promise<Reply> => {
    calls.push(method);
    const reply = replies[method as 'getChat' | 'getChatMember'];
    if (!reply) throw new Error(`unexpected ${method}`);
    return reply;
  };
  return { ask, calls };
}

const channel = { ok: true, result: { id: -1005982630644, type: 'channel', title: 'Private' } };
const group = { ok: true, result: { id: -4001, type: 'supergroup', title: 'Group' } };
const member = (result: Reply) => ({ ok: true, result });

describe('checkBotCanPost', () => {
  it('accepts a channel where the bot is an administrator who can post', async () => {
    const t = telegram({
      getChat: channel,
      getChatMember: member({ status: 'administrator', can_post_messages: true }),
    });
    expect(await checkBotCanPost(TOKEN, '-1005982630644', t.ask)).toEqual({ ok: true });
  });

  it('refuses a channel where the bot is only a member, and says what to do', async () => {
    const t = telegram({ getChat: channel, getChatMember: member({ status: 'member' }) });
    const result = await checkBotCanPost(TOKEN, '-1005982630644', t.ask);
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(/administrator.*post/i) });
  });

  it('refuses a channel where the administrator may not post', async () => {
    const t = telegram({
      getChat: channel,
      getChatMember: member({ status: 'administrator', can_post_messages: false }),
    });
    expect((await checkBotCanPost(TOKEN, '-1005982630644', t.ask)).ok).toBe(false);
  });

  it('accepts a group where the bot is a member', async () => {
    const t = telegram({ getChat: group, getChatMember: member({ status: 'member' }) });
    expect(await checkBotCanPost(TOKEN, '-4001', t.ask)).toEqual({ ok: true });
  });

  it('says the chat was not found when Telegram does not know it', async () => {
    const t = telegram({ getChat: { ok: false, error_code: 400, description: 'Bad Request: chat not found' } });
    const result = await checkBotCanPost(TOKEN, '-100999', t.ask);
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(/could not find that chat/i) });
  });

  it('says the bot is not in the chat when it was never added or was removed', async () => {
    const t = telegram({
      getChat: group,
      getChatMember: member({ status: 'left' }),
    });
    expect(await checkBotCanPost(TOKEN, '-4001', t.ask)).toEqual({
      ok: false,
      reason: expect.stringMatching(/not in that chat/i),
    });
  });

  it('says the bot is not in the chat when Telegram refuses because the bot was removed', async () => {
    const t = telegram({
      getChat: { ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the channel chat' },
    });
    expect(await checkBotCanPost(TOKEN, '-1005982630644', t.ask)).toEqual({
      ok: false,
      reason: expect.stringMatching(/not in that chat/i),
    });
  });

  it('does not tell the person to add a bot that is already in the group but restricted', async () => {
    const t = telegram({ getChat: group, getChatMember: member({ status: 'restricted' }) });
    expect(await checkBotCanPost(TOKEN, '-4001', t.ask)).toEqual({ ok: true });
  });

  it('lets the chat through when Telegram is busy and gives no definite answer', async () => {
    const t = telegram({ getChat: { ok: false, error_code: 429, description: 'Too Many Requests' } });
    expect(await checkBotCanPost(TOKEN, '-4001', t.ask)).toEqual({ ok: true });
  });

  it('lets the chat through when Telegram cannot be reached, because nothing is known', async () => {
    const ask = async (): Promise<Reply> => {
      throw new Error('network');
    };
    expect(await checkBotCanPost(TOKEN, '-4001', ask)).toEqual({ ok: true });
  });
});
