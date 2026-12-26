import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  telegramApi,
  connectCustomBot,
  addTelegramChannel,
  findTelegramBotConnection,
  checkBotCanPost,
  resolveAddRequest,
  used,
} = vi.hoisted(() => ({
  telegramApi: vi.fn(),
  connectCustomBot: vi.fn(),
  addTelegramChannel: vi.fn(),
  findTelegramBotConnection: vi.fn(),
  checkBotCanPost: vi.fn(),
  resolveAddRequest: vi.fn(),
  used: vi.fn(),
}));

vi.stubEnv('APP_URL', 'https://api.channelops.test');
vi.mock('../database.js', () => ({ getOwnerDb: () => ({}) }));
vi.mock('../services/telegram-connector.js', () => ({ telegramApi, connectCustomBot, addTelegramChannel }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findTelegramBotConnection,
}));
vi.mock('../services/telegram-chat-check.js', () => ({ checkBotCanPost }));
vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAddRequest,
}));
vi.mock('../repositories/shared-chats.js', () => ({ chatUsedByAnotherOrg: used }));

const { inspectBot, checkChats, bringBot } = await import('../services/telegram-bring-bot.js');

const TOKEN = '123:SECRET-TOKEN';
const caller = { orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' };
const db = {} as never;

const me = { ok: true, result: { username: 'old_bot', first_name: 'Old Bot' } };
const hook = (info: Record<string, unknown>) => ({ ok: true, result: info });

beforeEach(() => {
  vi.resetAllMocks();
  used.mockResolvedValue(false);
  checkBotCanPost.mockResolvedValue({ ok: true });
  findTelegramBotConnection.mockResolvedValue(null);
  resolveAddRequest.mockImplementation(async (_db, _c, body: { audiences: string[] }) => ({
    ok: true,
    placement: { spaceId: 'space-1', assignedBy: 'user-1', audienceIds: body.audiences.map((a) => `id-${a}`) },
  }));
  addTelegramChannel.mockImplementation(async (_db, _org, c: { chatId: string }) => ({ id: `ch-${c.chatId}` }));
  connectCustomBot.mockResolvedValue({ ok: true, connectionId: 'conn-1', botUsername: 'old_bot' });
});

describe('inspectBot', () => {
  it('refuses a token Telegram does not know', async () => {
    telegramApi.mockResolvedValueOnce({ ok: false });
    expect(await inspectBot(db, 'org-1', TOKEN)).toMatchObject({ ok: false, status: 400 });
  });

  it('says where the bot delivers today, by host only, never the address path', async () => {
    telegramApi
      .mockResolvedValueOnce(me)
      .mockResolvedValueOnce(
        hook({
          url: 'https://old.example.com/hooks/abc123secret',
          pending_update_count: 4,
          last_error_message: 'boom',
        }),
      );
    const r = await inspectBot(db, 'org-1', TOKEN);
    expect(r).toMatchObject({
      ok: true,
      botUsername: 'old_bot',
      botName: 'Old Bot',
      webhook: { state: 'elsewhere', host: 'old.example.com', pendingUpdates: 4, lastError: 'boom' },
    });
    expect(JSON.stringify(r)).not.toContain('abc123secret');
    expect(JSON.stringify(r)).not.toContain('SECRET-TOKEN');
  });

  it('says when nothing is set, which means it may be polling', async () => {
    telegramApi.mockResolvedValueOnce(me).mockResolvedValueOnce(hook({ url: '', pending_update_count: 0 }));
    expect(await inspectBot(db, 'org-1', TOKEN)).toMatchObject({ ok: true, webhook: { state: 'none', host: null } });
  });

  it('says when it already points here, and when the organisation already has this bot', async () => {
    findTelegramBotConnection.mockResolvedValue({ id: 'c1' });
    telegramApi
      .mockResolvedValueOnce(me)
      .mockResolvedValueOnce(hook({ url: 'https://api.channelops.test/webhooks/telegram/x', pending_update_count: 0 }));
    expect(await inspectBot(db, 'org-1', TOKEN)).toMatchObject({
      ok: true,
      alreadyConnected: true,
      webhook: { state: 'here' },
    });
  });
});

describe('checkChats', () => {
  it('takes the name from Telegram when none is given, and keeps a given name', async () => {
    telegramApi.mockImplementation(async (_m: string, body: { chat_id: string }) => ({
      ok: true,
      result: { title: `Title ${body.chat_id}` },
    }));
    const out = await checkChats('org-1', TOKEN, [{ chatId: '-1001' }, { chatId: '-1002', name: 'Mine' }]);
    expect(out).toEqual([
      { chatId: '-1001', ok: true, name: 'Title -1001' },
      { chatId: '-1002', ok: true, name: 'Mine' },
    ]);
  });

  it('says in plain words why a channel cannot be added, without stopping the others', async () => {
    telegramApi.mockResolvedValue({ ok: true, result: { title: 'T' } });
    checkBotCanPost.mockImplementation(async (_t: string, id: string) =>
      id === '-1'
        ? { ok: false, reason: 'The bot is not in that chat yet. Add it first, then try again.' }
        : { ok: true },
    );
    used.mockImplementation(async (_db: unknown, _org: string, _p: string, id: string) => id === '-2');
    const out = await checkChats('org-1', TOKEN, [{ chatId: '-1' }, { chatId: '-2' }, { chatId: '-3' }]);
    expect(out.map((r) => r.ok)).toEqual([false, false, true]);
    expect(out[0]).toMatchObject({ reason: expect.stringContaining('not in that chat') });
    expect(out[1]).toMatchObject({ reason: expect.stringContaining('Another company') });
  });

  it('does not repeat the same chat', async () => {
    telegramApi.mockResolvedValue({ ok: true, result: { title: 'T' } });
    const out = await checkChats('org-1', TOKEN, [{ chatId: '-1' }, { chatId: ' -1 ' }]);
    expect(out).toHaveLength(1);
  });
});

describe('bringBot', () => {
  const base = { token: TOKEN, env: 'live' as const, chats: [{ chatId: '-1', audience: 'Validators' }] };

  beforeEach(() => telegramApi.mockResolvedValue({ ok: true, result: { title: 'T' } }));

  it('does not touch the bot when no channel can be added', async () => {
    checkBotCanPost.mockResolvedValue({ ok: false, reason: 'no' });
    const r = await bringBot(db, caller, base);
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(connectCustomBot).not.toHaveBeenCalled();
  });

  it('connects the bot, then adds each checked channel with its own audience', async () => {
    const r = await bringBot(db, caller, {
      ...base,
      audience: 'Everyone',
      chats: [{ chatId: '-1', audience: 'Validators' }, { chatId: '-2' }],
    });
    expect(connectCustomBot).toHaveBeenCalledWith(db, 'org-1', TOKEN);
    expect(resolveAddRequest).toHaveBeenNthCalledWith(1, db, caller, { spaceId: undefined, audiences: ['Validators'] });
    expect(resolveAddRequest).toHaveBeenNthCalledWith(2, db, caller, { spaceId: undefined, audiences: ['Everyone'] });
    expect(addTelegramChannel).toHaveBeenCalledTimes(2);
    expect(addTelegramChannel.mock.calls[0]![2]).toMatchObject({ connectionId: 'conn-1', env: 'live', chatId: '-1' });
    expect(r).toMatchObject({ ok: true, connectionId: 'conn-1', botUsername: 'old_bot' });
  });

  it('leaves out a live channel with no audience, and says so', async () => {
    const r = await bringBot(db, caller, { ...base, chats: [{ chatId: '-1', audience: 'A' }, { chatId: '-2' }] });
    expect(r.ok && r.results).toEqual([
      expect.objectContaining({ chatId: '-1', ok: true }),
      expect.objectContaining({ chatId: '-2', ok: false, reason: expect.stringContaining('audience') }),
    ]);
    expect(addTelegramChannel).toHaveBeenCalledTimes(1);
  });

  it('adds a test channel without an audience', async () => {
    const r = await bringBot(db, caller, { token: TOKEN, env: 'test', chats: [{ chatId: '-9' }] });
    expect(r.ok && r.results[0]).toMatchObject({ ok: true });
  });

  it('sends a short test message to each added channel only when asked', async () => {
    await bringBot(db, caller, base);
    expect(telegramApi.mock.calls.some((c) => c[0] === 'sendMessage')).toBe(false);
    await bringBot(db, caller, { ...base, sendTest: true });
    const sent = telegramApi.mock.calls.filter((c) => c[0] === 'sendMessage');
    expect(sent).toHaveLength(1);
    expect(sent[0]![1]).toMatchObject({ chat_id: '-1' });
  });

  it('keeps going when one channel fails to save', async () => {
    addTelegramChannel.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ id: 'ch-2' });
    const r = await bringBot(db, caller, {
      ...base,
      chats: [
        { chatId: '-1', audience: 'A' },
        { chatId: '-2', audience: 'A' },
      ],
    });
    expect(r.ok && r.results.map((x) => x.ok)).toEqual([false, true]);
  });

  it('passes on why the bot could not be connected', async () => {
    connectCustomBot.mockResolvedValue({ ok: false, status: 502, error: 'Telegram would not accept it' });
    expect(await bringBot(db, caller, base)).toEqual({ ok: false, status: 502, error: 'Telegram would not accept it' });
    expect(addTelegramChannel).not.toHaveBeenCalled();
  });
});
