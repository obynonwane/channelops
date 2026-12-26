/**
 * Linking a channel: the bot is an administrator of a broadcast channel and the person posts "/connect <code>" there.
 * Telegram sends that as a channel_post (a chat, a sender_chat and text, with no "from"). The payloads below are the
 * shapes Telegram really sent to a test bot. Mocks the database and Telegram.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      channels: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
      platformConnections: { findFirst: vi.fn().mockResolvedValue(null) },
    },
    select: vi.fn().mockReturnValue({ from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({ returning: vi.fn().mockResolvedValue([{ id: 'conn-1' }]) }),
    }),
  }),
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn().mockResolvedValue(null),
}));
const upsertChannel = vi.fn().mockResolvedValue({ id: 'chan-1', name: 'Private channel' });
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  upsertChannel: (...args: unknown[]) => upsertChannel(...args),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { app } from '../app.js';
import { createInviteSession, getInviteSession, WEBHOOK_UPDATES } from '../services/telegram-connector.js';
import { handleCustomBotUpdate } from '../services/telegram-updates.js';

const CHANNEL_ID = -1005982630644;
const channelPost = (text: string, chatType = 'channel') => ({
  update_id: 929689468,
  channel_post: {
    message_id: 3,
    sender_chat: { id: CHANNEL_ID, title: 'Throwawayprivatechannel', type: chatType },
    chat: { id: CHANNEL_ID, title: 'Throwawayprivatechannel', type: chatType },
    date: 1782234000,
    text,
  },
});

async function post(body: unknown): Promise<Response> {
  return await app.fetch(
    new Request('http://localhost/webhooks/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'wh-secret' },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  process.env['TELEGRAM_BOT_TOKEN'] = '777:shared';
  process.env['TELEGRAM_WEBHOOK_SECRET'] = 'wh-secret';
  mockFetch.mockResolvedValue({
    json: () => Promise.resolve({ ok: true, result: { id: 777, username: 'SharedBot' } }),
  });
});
afterEach(() => {
  delete process.env['TELEGRAM_BOT_TOKEN'];
  delete process.env['TELEGRAM_WEBHOOK_SECRET'];
  vi.clearAllMocks();
});

describe('channel posts', () => {
  it('are among the updates the bot asks Telegram for', () => {
    expect(WEBHOOK_UPDATES).toContain('channel_post');
  });

  it('link a channel when the shared bot reads "/connect <code>" there', async () => {
    const code = createInviteSession('org-1', null, null, 'user-1', ['aud-1']);
    expect((await post(channelPost(`/connect ${code}`))).status).toBe(200);
    expect(upsertChannel).toHaveBeenCalledTimes(1);
    expect(upsertChannel.mock.calls[0]?.[1]).toMatchObject({
      orgId: 'org-1',
      externalId: String(CHANNEL_ID),
      name: 'Throwawayprivatechannel',
    });
    expect(getInviteSession(code)?.detectedChannelId).toBe('chan-1');
  });

  it('are ignored when they carry no invite code', async () => {
    await post(channelPost('This is the very first mesage'));
    expect(upsertChannel).not.toHaveBeenCalled();
  });

  it('are ignored when the code is unknown', async () => {
    await post(channelPost('/connect nosuchcode123'));
    expect(upsertChannel).not.toHaveBeenCalled();
  });

  it('link a channel when a bot of the organisation reads the code, but only for its own organisation', async () => {
    const own = createInviteSession('org-1', null, null, 'user-1', ['aud-1']);
    const other = createInviteSession('org-2', null, null, 'user-2', ['aud-2']);
    const bot = { connectionId: 'conn-own', orgId: 'org-1', token: '555:own' };
    const db = {} as Parameters<typeof handleCustomBotUpdate>[0];
    await handleCustomBotUpdate(db, bot, channelPost(`/connect ${other}`));
    expect(upsertChannel).not.toHaveBeenCalled();
    await handleCustomBotUpdate(db, bot, channelPost(`/connect ${own}`));
    expect(upsertChannel).toHaveBeenCalledTimes(1);
    expect(upsertChannel.mock.calls[0]?.[1]).toMatchObject({ orgId: 'org-1', platformConnectionId: 'conn-own' });
  });
});
