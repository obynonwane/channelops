import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { getConn, addChannel, resolveAdd, getContact } = vi.hoisted(() => ({
  getConn: vi.fn(),
  addChannel: vi.fn(),
  resolveAdd: vi.fn(),
  getContact: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../services/telegram-chat-check.js', () => ({ checkBotCanPost: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock('../services/telegram-bot-choice.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  botTokenFor: vi.fn().mockResolvedValue('777:token'),
}));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformConnection: getConn,
  findConnectionForPlatform: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserContact: getContact,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', 'org_owner');
    await next();
  },
}));
vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAddRequest: resolveAdd,
}));
vi.mock('../services/telegram-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  addTelegramChannel: addChannel,
  getSharedBotInfo: async () => ({ username: 'shared_bot' }),
}));

const { telegramBotOfOrg } = await import('../services/telegram-bot-choice.js');
const { telegramRoute } = await import('../routes/connectors/telegram.js');
const app = new Hono().route('/t', telegramRoute);
const BOT = '11111111-1111-4111-8111-111111111111';
const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const own = (over: object = {}) => ({
  id: BOT,
  platform: 'telegram',
  status: 'active',
  meta: { botUsername: 'second_bot' },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  getContact.mockResolvedValue({ email: 'a@b.test' });
  resolveAdd.mockResolvedValue({
    ok: true,
    placement: { spaceId: 'space-1', assignedBy: 'user-1', audienceIds: ['aud-1'] },
  });
  addChannel.mockResolvedValue({ id: 'ch-1' });
});

describe('telegramBotOfOrg', () => {
  it('gives the username of an active Telegram bot of the organisation', async () => {
    getConn.mockResolvedValue(own());
    expect(await telegramBotOfOrg({} as never, 'org-1', BOT)).toEqual({ connectionId: BOT, username: 'second_bot' });
  });

  it.each([
    ['another platform', own({ platform: 'slack' })],
    ['a bot that is not active', own({ status: 'revoked' })],
    ['a bot with no username', own({ meta: {} })],
    ['nothing found', undefined],
  ])('gives nothing for %s', async (_name, conn) => {
    getConn.mockResolvedValue(conn);
    expect(await telegramBotOfOrg({} as never, 'org-1', BOT)).toBeNull();
  });
});

describe('choosing the bot', () => {
  it('shows the chosen bot in /bot-info', async () => {
    getConn.mockResolvedValue(own());
    const body = await (await app.request(`/t/bot-info?connectionId=${BOT}`)).json();
    expect(body).toMatchObject({ botUsername: 'second_bot', startgroupBase: 'https://t.me/second_bot?startgroup=' });
  });

  it('says it could not find a bot that is not theirs', async () => {
    getConn.mockResolvedValue(undefined);
    expect((await app.request(`/t/bot-info?connectionId=${BOT}`)).status).toBe(404);
  });

  it('builds the invite link for the chosen bot', async () => {
    getConn.mockResolvedValue(own());
    const res = await app.request('/t/invite', json({ connectionId: BOT, env: 'test', audiences: [] }));
    const body = (await res.json()) as { startgroupLink: string };
    expect(res.status).toBe(200);
    expect(body.startgroupLink).toContain('https://t.me/second_bot?startgroup=');
  });

  it('refuses an invite for a bot that is not theirs', async () => {
    getConn.mockResolvedValue(undefined);
    const res = await app.request('/t/invite', json({ connectionId: BOT, env: 'test', audiences: [] }));
    expect(res.status).toBe(404);
  });

  it('adds a group by chat id through the chosen bot', async () => {
    getConn.mockResolvedValue(own());
    const res = await app.request(
      '/t/channels',
      json({ chatId: '-100', chatName: 'Partners', connectionId: BOT, env: 'live', audiences: ['Partners'] }),
    );
    expect(res.status).toBe(201);
    expect(addChannel).toHaveBeenCalledWith({}, 'org-1', expect.objectContaining({ connectionId: BOT }));
  });

  it('refuses to add a group through a bot that is not theirs', async () => {
    getConn.mockResolvedValue(undefined);
    const res = await app.request(
      '/t/channels',
      json({ chatId: '-100', chatName: 'Partners', connectionId: BOT, env: 'live', audiences: ['Partners'] }),
    );
    expect(res.status).toBe(404);
    expect(addChannel).not.toHaveBeenCalled();
  });

  it('keeps the old behaviour when no bot is chosen', async () => {
    const res = await app.request(
      '/t/channels',
      json({ chatId: '-100', chatName: 'Partners', env: 'live', audiences: ['Partners'] }),
    );
    expect(res.status).toBe(201);
    expect(addChannel.mock.calls[0]?.[2]).not.toHaveProperty('connectionId');
  });
});
