import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { inspectBot, checkChats, bringBot } = vi.hoisted(() => ({
  inspectBot: vi.fn(),
  checkChats: vi.fn(),
  bringBot: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', 'org_owner');
    await next();
  },
}));
vi.mock('../services/telegram-bring-bot.js', () => ({ inspectBot, checkChats, bringBot }));

const { telegramBringRoute } = await import('../routes/connectors/telegram-bring.js');
const app = new Hono().route('/b', telegramBringRoute);

const post = (path: string, body: unknown) =>
  app.request(`/b${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => vi.resetAllMocks());

describe('POST /inspect', () => {
  it('returns what the service found', async () => {
    inspectBot.mockResolvedValue({ ok: true, botUsername: 'b', botName: 'B', alreadyConnected: false, webhook: {} });
    const res = await post('/inspect', { botToken: '1:x' });
    expect(res.status).toBe(200);
    expect(inspectBot).toHaveBeenCalledWith({}, 'org-1', '1:x');
  });

  it('passes on a refused token as a plain message', async () => {
    inspectBot.mockResolvedValue({ ok: false, status: 400, error: 'Telegram did not accept that token.' });
    const res = await post('/inspect', { botToken: '1:x' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Telegram did not accept that token.' });
  });

  it('needs a token', async () => {
    expect((await post('/inspect', {})).status).toBe(400);
  });
});

describe('POST /check', () => {
  it('checks the chats and returns one result each', async () => {
    checkChats.mockResolvedValue([{ chatId: '-1', ok: true, name: 'T' }]);
    const res = await post('/check', { botToken: '1:x', chats: [{ chatId: '-1' }] });
    expect(await res.json()).toEqual({ results: [{ chatId: '-1', ok: true, name: 'T' }] });
  });

  it('refuses an empty list and a list over 30', async () => {
    expect((await post('/check', { botToken: '1:x', chats: [] })).status).toBe(400);
    const many = Array.from({ length: 31 }, (_, i) => ({ chatId: `-${i + 1}` }));
    expect((await post('/check', { botToken: '1:x', chats: many })).status).toBe(400);
    expect(checkChats).not.toHaveBeenCalled();
  });
});

describe('POST /commit', () => {
  const body = { botToken: '1:x', env: 'live', audience: 'Validators', chats: [{ chatId: '-1' }] };

  it('connects the bot and returns the per-channel results with 201', async () => {
    bringBot.mockResolvedValue({ ok: true, connectionId: 'c1', botUsername: 'b', results: [] });
    const res = await post('/commit', { ...body, testText: 'Test message, please ignore.' });
    expect(res.status).toBe(201);
    expect(bringBot).toHaveBeenCalledWith(
      {},
      { orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' },
      expect.objectContaining({
        token: '1:x',
        env: 'live',
        audience: 'Validators',
        testText: 'Test message, please ignore.',
      }),
    );
  });

  it('says why nothing was changed', async () => {
    bringBot.mockResolvedValue({
      ok: false,
      status: 400,
      error: 'None of these channels can be added yet. Nothing was changed.',
    });
    const res = await post('/commit', body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('Nothing was changed');
  });

  it('refuses test text over 300 characters', async () => {
    expect((await post('/commit', { ...body, testText: 'x'.repeat(301) })).status).toBe(400);
    expect(bringBot).not.toHaveBeenCalled();
  });

  it('never echoes the token back', async () => {
    bringBot.mockResolvedValue({ ok: true, connectionId: 'c1', botUsername: 'b', results: [] });
    expect(await (await post('/commit', body)).text()).not.toContain('1:x');
  });
});
