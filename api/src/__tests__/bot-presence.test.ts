import { describe, it, expect, vi } from 'vitest';
import { slackPresence, telegramPresence } from '../services/bot-presence.js';

const TOKEN = '123456:secret-part';
const ask = (reply: Record<string, unknown> | Error) =>
  vi.fn().mockImplementation(() => (reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply)));

describe('telegramPresence', () => {
  it('asks about the bot itself, with the id from its token', async () => {
    const fn = ask({ ok: true, result: { status: 'administrator' } });
    expect(await telegramPresence(TOKEN, '-100', fn)).toEqual({ presence: 'present' });
    expect(fn).toHaveBeenCalledWith('getChatMember', { chat_id: '-100', user_id: 123456 }, TOKEN);
  });

  it.each(['creator', 'administrator', 'member'])('%s means present', async (status) => {
    expect((await telegramPresence(TOKEN, '1', ask({ ok: true, result: { status } }))).presence).toBe('present');
  });

  it.each(['left', 'kicked'])('%s means absent', async (status) => {
    expect((await telegramPresence(TOKEN, '1', ask({ ok: true, result: { status } }))).presence).toBe('absent');
  });

  it('reads a restricted bot by whether it is still a member', async () => {
    const yes = ask({ ok: true, result: { status: 'restricted', is_member: true } });
    const no = ask({ ok: true, result: { status: 'restricted', is_member: false } });
    expect((await telegramPresence(TOKEN, '1', yes)).presence).toBe('present');
    expect((await telegramPresence(TOKEN, '1', no)).presence).toBe('absent');
  });

  it.each([
    [400, 'Bad Request: chat not found'],
    [403, 'Forbidden: bot was kicked from the group chat'],
    [403, 'Forbidden: bot is not a member of the supergroup chat'],
  ])('a %s "%s" answer means absent', async (error_code, description) => {
    const result = await telegramPresence(TOKEN, '1', ask({ ok: false, error_code, description }));
    expect(result.presence).toBe('absent');
  });

  it('never calls a rate limit or a server error "absent"', async () => {
    const limited = await telegramPresence(
      TOKEN,
      '1',
      ask({ ok: false, error_code: 429, description: 'Too Many Requests' }),
    );
    const broken = await telegramPresence(TOKEN, '1', ask({ ok: false, error_code: 502, description: 'Bad Gateway' }));
    expect(limited.presence).toBe('unknown');
    expect(broken.presence).toBe('unknown');
  });

  it('says it could not check when the network fails or the token has no bot id', async () => {
    expect((await telegramPresence(TOKEN, '1', ask(new Error('offline')))).presence).toBe('unknown');
    expect((await telegramPresence('not-a-token', '1', ask({ ok: true, result: {} }))).presence).toBe('unknown');
  });
});

describe('slackPresence', () => {
  const reply = (body: Record<string, unknown>) => vi.fn().mockResolvedValue({ json: () => Promise.resolve(body) });

  it('asks about the channel with the app token', async () => {
    const fn = reply({ ok: true, channel: { is_member: true } });
    expect(await slackPresence('xoxb-token', 'C1', fn)).toEqual({ presence: 'present' });
    expect(fn.mock.calls[0]?.[0]).toBe('https://slack.com/api/conversations.info?channel=C1');
    expect(fn.mock.calls[0]?.[1].headers.Authorization).toBe('Bearer xoxb-token');
  });

  it('a private channel the bot is not a member of is absent', async () => {
    const body = { ok: true, channel: { is_member: false, is_private: true } };
    expect((await slackPresence('t', 'C1', reply(body))).presence).toBe('absent');
  });

  it('a public channel the bot has not joined is unknown, since an app can post there without joining', async () => {
    expect((await slackPresence('t', 'C1', reply({ ok: true, channel: { is_member: false } }))).presence).toBe(
      'unknown',
    );
  });

  it.each(['channel_not_found', 'not_in_channel'])('%s means absent', async (error) => {
    expect((await slackPresence('t', 'C1', reply({ ok: false, error }))).presence).toBe('absent');
  });

  it('never calls a rate limit or a bad key "absent"', async () => {
    expect((await slackPresence('t', 'C1', reply({ ok: false, error: 'ratelimited' }))).presence).toBe('unknown');
    expect((await slackPresence('t', 'C1', reply({ ok: false, error: 'invalid_auth' }))).presence).toBe('unknown');
  });

  it('a network error is unknown', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('down'));
    expect((await slackPresence('t', 'C1', fn)).presence).toBe('unknown');
  });
});
