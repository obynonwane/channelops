/**
 * The Telegram card: the invite carries a link for channels, and adding a chat by its ID first checks that the bot is
 * really there and can post, saying in plain words what to fix when it is not.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { encryptSecret } from '../lib/secrets.js';

const {
  resolveAddRequest,
  addTelegramChannel,
  checkBotCanPost,
  getPlatformConnection,
  refreshOwnBotWebhook,
  findConnection,
  sharedToken,
} = vi.hoisted(() => ({
  findConnection: vi.fn(),
  sharedToken: vi.fn(),
  refreshOwnBotWebhook: vi.fn().mockResolvedValue(undefined),
  resolveAddRequest: vi.fn(),
  addTelegramChannel: vi.fn(),
  checkBotCanPost: vi.fn(),
  getPlatformConnection: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findConnectionForPlatform: findConnection,
  getPlatformConnection,
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserContact: vi.fn().mockResolvedValue({ email: 'op@example.com' }),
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
  resolveAddRequest,
}));
vi.mock('../services/telegram-chat-check.js', () => ({ checkBotCanPost }));
vi.mock('../services/telegram-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedBotInfo: vi.fn().mockResolvedValue({ id: '1', username: 'SharedBot' }),
  getSharedBotToken: sharedToken,
  createInviteSession: vi.fn().mockReturnValue('code-1'),
  addTelegramChannel,
  refreshOwnBotWebhook,
}));

const { telegramRoute } = await import('../routes/connectors/telegram.js');
const app = new Hono().route('/t', telegramRoute);

const call = (path: string, body: object) =>
  app.request(`/t${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audiences: ['Partners'], env: 'live', ...body }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  resolveAddRequest.mockResolvedValue({
    ok: true,
    placement: { spaceId: 's-1', assignedBy: 'user-1', audienceIds: ['aud-1'] },
  });
  addTelegramChannel.mockResolvedValue({ id: 'chan-1', name: 'Private' });
  checkBotCanPost.mockResolvedValue({ ok: true });
  findConnection.mockResolvedValue(undefined);
  sharedToken.mockReturnValue('777:shared');
});

describe('POST /invite', () => {
  it('returns a link for channels that adds the bot as an administrator who can post', async () => {
    const body = (await (await call('/invite', {})).json()) as { startchannelLink: string; startgroupLink: string };
    expect(body.startgroupLink).toBe('https://t.me/SharedBot?startgroup=code-1');
    expect(body.startchannelLink).toBe('https://t.me/SharedBot?startchannel&admin=post_messages');
  });
});

describe('POST /invite with a bot of the organisation’s own', () => {
  it('sets the bot’s webhook again, so bots connected before channel posts existed hear them', async () => {
    const CONN = '22222222-2222-4222-8222-222222222222';
    getPlatformConnection.mockResolvedValue({
      id: CONN,
      platform: 'telegram',
      status: 'active',
      meta: { sharedBot: false, botUsername: 'OwnBot', token: encryptSecret('555:own-bot') },
    });
    expect((await call('/invite', { connectionId: CONN })).status).toBe(200);
    expect(refreshOwnBotWebhook).toHaveBeenCalledWith(expect.anything(), CONN);
  });

  it('does not touch the webhook when the request is refused', async () => {
    resolveAddRequest.mockResolvedValueOnce({ ok: false, status: 400, error: 'Pick an audience.' });
    getPlatformConnection.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      platform: 'telegram',
      status: 'active',
      meta: { sharedBot: false, botUsername: 'OwnBot', token: encryptSecret('555:own-bot') },
    });
    await call('/invite', { connectionId: '22222222-2222-4222-8222-222222222222' });
    expect(refreshOwnBotWebhook).not.toHaveBeenCalled();
  });

  it('leaves the shared bot alone', async () => {
    await call('/invite', {});
    expect(refreshOwnBotWebhook).not.toHaveBeenCalled();
  });
});

describe('POST /channels (add by chat ID)', () => {
  const add = (extra: object = {}) => call('/channels', { chatId: '-1005982630644', chatName: 'Private', ...extra });

  it('adds the chat when the bot can post there', async () => {
    expect((await add()).status).toBe(201);
    expect(checkBotCanPost).toHaveBeenCalledWith('777:shared', '-1005982630644');
  });

  it('checks with the organisation’s own bot when it has one and the request names none', async () => {
    findConnection.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      platform: 'telegram',
      status: 'active',
      meta: { sharedBot: false, botUsername: 'OwnBot', token: encryptSecret('555:own-bot') },
    });
    await add();
    expect(checkBotCanPost).toHaveBeenCalledWith('555:own-bot', '-1005982630644');
  });

  it('says the bot is not set up, instead of failing, when the server has no shared bot', async () => {
    sharedToken.mockImplementation(() => {
      throw new Error('TELEGRAM_BOT_TOKEN is not set');
    });
    const res = await add();
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toMatch(/not configured/i);
    expect(addTelegramChannel).not.toHaveBeenCalled();
  });

  it('refuses with Telegram’s reason in plain words when the bot cannot post, and adds nothing', async () => {
    checkBotCanPost.mockResolvedValueOnce({
      ok: false,
      reason: 'Make the bot an administrator who can post messages.',
    });
    const res = await add();
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      'Make the bot an administrator who can post messages.',
    );
    expect(addTelegramChannel).not.toHaveBeenCalled();
  });

  it('checks with the token of the organisation’s own bot when one is chosen', async () => {
    const CONN = '22222222-2222-4222-8222-222222222222';
    getPlatformConnection.mockResolvedValue({
      id: CONN,
      platform: 'telegram',
      status: 'active',
      meta: { sharedBot: false, botUsername: 'OwnBot', token: encryptSecret('555:own-bot') },
    });
    await add({ connectionId: CONN });
    expect(checkBotCanPost).toHaveBeenCalledTimes(1);
    expect(checkBotCanPost).toHaveBeenCalledWith('555:own-bot', '-1005982630644');
  });
});
