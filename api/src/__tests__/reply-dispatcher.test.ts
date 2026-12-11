import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { dispatchReply } from '../services/reply-dispatcher.js';
import { encryptSecret } from '../lib/secrets.js';
import type { Db } from '../db/index.js';

vi.mock('../services/can-send.js', () => ({
  assertCanSend: vi.fn().mockResolvedValue(undefined),
  readOnlyMessage: vi.fn().mockResolvedValue(null),
  sendFailure: (err: unknown) => ({ body: { error: String(err) }, status: 400 }),
  READ_ONLY_MESSAGE: 'read only',
}));

function fakeDb(meta: Record<string, unknown> | null, platform = 'telegram'): Db {
  return {
    query: {
      monitoredMessages: { findFirst: vi.fn().mockResolvedValue({ id: 'm1', channelId: 'c1', externalMsgId: '7' }) },
      channels: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1', platform, externalId: '-100', platformConnectionId: 'p1' }),
      },
      platformConnections: { findFirst: vi.fn().mockResolvedValue({ id: 'p1', meta }) },
    },
  } as unknown as Db;
}

describe('dispatchReply on Telegram', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockResolvedValue({ json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'shared-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    fetchMock.mockReset();
  });

  it('replies through the shared bot when the connection holds no token', async () => {
    const result = await dispatchReply(fakeDb({ sharedBot: true }), 'm1', 'o1', 'hello');
    expect(result).toEqual({ sent: true, platform: 'telegram' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.telegram.org/botshared-token/sendMessage');
  });

  it("replies through the organisation's own bot when the connection holds a token", async () => {
    const meta = { sharedBot: false, token: encryptSecret('own-token') };
    await dispatchReply(fakeDb(meta), 'm1', 'o1', 'hello');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.telegram.org/botown-token/sendMessage');
  });

  it('fails plainly when the shared bot is not configured', async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '');
    await expect(dispatchReply(fakeDb({ sharedBot: true }), 'm1', 'o1', 'hello')).rejects.toThrow('TELEGRAM_BOT_TOKEN');
  });

  it("sends the chat, the text and the quoted message in the shared bot's request", async () => {
    await dispatchReply(fakeDb({ sharedBot: true }), 'm1', 'o1', 'hello');
    const sent = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as { body: string }).body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ chat_id: '-100', text: 'hello', reply_to_message_id: 7 });
  });

  it('refuses a token-less connection that is not marked as the shared bot', async () => {
    await expect(dispatchReply(fakeDb({ sharedBot: false }), 'm1', 'o1', 'hello')).rejects.toThrow(
      'No token on connection',
    );
    await expect(dispatchReply(fakeDb({}), 'm1', 'o1', 'hello')).rejects.toThrow('No token on connection');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never falls back to the shared bot for another platform', async () => {
    await expect(dispatchReply(fakeDb({ sharedBot: true }, 'slack'), 'm1', 'o1', 'hello')).rejects.toThrow(
      'No token on connection',
    );
  });

  it('replies through a bot saved by the older connect flow, as the worker sends with it', async () => {
    for (const sharedBot of [false, true]) {
      fetchMock.mockClear();
      await dispatchReply(fakeDb({ sharedBot, customBotToken: encryptSecret('legacy-token') }), 'm1', 'o1', 'hello');
      expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.telegram.org/botlegacy-token/sendMessage');
    }
  });
});
