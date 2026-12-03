import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { dispatchReply } from '../services/reply-dispatcher.js';
import { encryptSecret } from '../lib/secrets.js';
import type { Db } from '../db/index.js';

function fakeDb(meta: Record<string, unknown> | null): Db {
  return {
    query: {
      monitoredMessages: { findFirst: vi.fn().mockResolvedValue({ id: 'm1', channelId: 'c1', externalMsgId: '7' }) },
      channels: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'c1', platform: 'telegram', externalId: '-100', platformConnectionId: 'p1' }),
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
});
