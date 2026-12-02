import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';

const ingestMessage = vi.fn();
const getInviteSession = vi.fn();
const setTelegramBotBranding = vi.fn();
const handleMyChatMember = vi.fn();
const getChannel = vi.fn();
const findMonitored = vi.fn();
const listChannelsOnPlatform = vi.fn();
const markChannelDisconnected = vi.fn();
const listChannelSummaries = vi.fn();
const findConnection = vi.fn();
const listConnectionSummaries = vi.fn();
const updateConnectionMeta = vi.fn();
const getOrgPlan = vi.fn();
const getUserContact = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getChannel,
  findMonitoredChannelsAcrossOrgs: findMonitored,
  listChannelsOnPlatformAcrossOrgs: listChannelsOnPlatform,
  markChannelDisconnected,
  listChannelSummariesByConnection: listChannelSummaries,
}));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findConnectionForPlatform: findConnection,
  listConnectionSummariesByOrg: listConnectionSummaries,
  updatePlatformConnectionMeta: updateConnectionMeta,
}));
vi.mock('../repositories/plan-limits.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrgPlan,
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserContact,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));
vi.mock('../services/telegram-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getInviteSession,
  setTelegramBotBranding,
  handleMyChatMember,
  handleStartCommand: vi.fn(),
  handleConnectWithoutCode: vi.fn(),
}));

const { telegramRoute } = await import('../routes/connectors/telegram.js');
const app = new Hono().route('/t', telegramRoute);

const WEBHOOK_SECRET = 'telegram-secret-token';
const webhook = (
  body: unknown,
  headers: Record<string, string> = { 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
) =>
  app.request('/t/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const groupMessage = {
  message: {
    message_id: 7,
    text: 'hello',
    chat: { id: -100, type: 'group', title: 'Group' },
    from: { id: 5, first_name: 'Ada', last_name: 'Lovelace' },
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', WEBHOOK_SECRET);
  findMonitored.mockResolvedValue([]);
  listChannelsOnPlatform.mockResolvedValue([]);
  getChannel.mockResolvedValue(null);
  findConnection.mockResolvedValue(undefined);
  getOrgPlan.mockResolvedValue('starter');
  getUserContact.mockResolvedValue(undefined);
  ingestMessage.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('webhook', () => {
  it('refuses an update that does not carry the secret token Telegram was told to send', async () => {
    findMonitored.mockResolvedValue([{ id: 'chan-1', orgId: 'org-1', platformConnectionId: 'conn-1' }]);
    expect((await webhook(groupMessage, {})).status).toBe(401);
    expect((await webhook(groupMessage, { 'x-telegram-bot-api-secret-token': 'wrong' })).status).toBe(401);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('refuses every update while TELEGRAM_WEBHOOK_SECRET is not set', async () => {
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', '');
    findMonitored.mockResolvedValue([{ id: 'chan-1', orgId: 'org-1', platformConnectionId: 'conn-1' }]);
    expect((await webhook(groupMessage, {})).status).toBe(503);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ingests a message from a monitored channel under the connection that owns it', async () => {
    findMonitored.mockResolvedValueOnce([{ id: 'chan-1', orgId: 'org-1', platformConnectionId: 'conn-1' }]);
    const res = await webhook(groupMessage);
    expect(res.status).toBe(200);
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage.mock.calls[0]![1]).toMatchObject({
      orgId: 'org-1',
      platform: 'telegram',
      externalChannelId: '-100',
      externalMsgId: '7',
      senderId: '5',
      senderName: 'Ada Lovelace',
      body: 'hello',
    });
  });

  it('drops a message when two organisations monitor the same chat, since it cannot tell whose it is', async () => {
    findMonitored.mockResolvedValueOnce([
      { id: 'chan-1', orgId: 'org-1', platformConnectionId: 'conn-1' },
      { id: 'chan-2', orgId: 'org-2', platformConnectionId: 'conn-2' },
    ]);
    await webhook(groupMessage);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ignores a message from a channel that is not monitored', async () => {
    findMonitored.mockResolvedValueOnce([]);
    await webhook(groupMessage);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('marks the channel disconnected when the bot is removed from the group', async () => {
    listChannelsOnPlatform.mockResolvedValueOnce([{ id: 'chan-1' }]);
    await webhook({
      my_chat_member: { new_chat_member: { status: 'kicked' }, chat: { id: -100, title: 'Group' } },
    });
    expect(handleMyChatMember).toHaveBeenCalledWith(expect.anything(), 'kicked', '-100', 'Group');
    expect(markChannelDisconnected).toHaveBeenCalledWith(expect.anything(), 'chan-1');
  });

  it('does not touch channel health when the bot is only promoted', async () => {
    await webhook({
      my_chat_member: { new_chat_member: { status: 'administrator' }, chat: { id: -100, title: 'Group' } },
    });
    expect(markChannelDisconnected).not.toHaveBeenCalled();
  });
});

describe('setup-webhook', () => {
  it('refuses a caller without the admin key, including when no admin key is configured', async () => {
    vi.stubEnv('ADMIN_API_KEY', undefined);
    expect((await app.request('/t/setup-webhook')).status).toBe(403);
    vi.stubEnv('ADMIN_API_KEY', 'admin-key');
    expect((await app.request('/t/setup-webhook', { headers: { 'x-admin-key': 'nope' } })).status).toBe(403);
  });
});

describe('pending group detection', () => {
  it('returns the detected channel for this organisation', async () => {
    getInviteSession.mockReturnValueOnce({ orgId: 'org-1', detectedChannelId: 'chan-1' });
    getChannel.mockResolvedValueOnce({ id: 'chan-1', name: 'Group' });
    const res = await app.request('/t/pending/abc');
    expect(await res.json()).toEqual({ detected: true, channel: { id: 'chan-1', name: 'Group' } });
  });

  it('treats another organisation’s code as expired', async () => {
    getInviteSession.mockReturnValueOnce({ orgId: 'org-2', detectedChannelId: 'chan-1' });
    const res = await app.request('/t/pending/abc');
    expect(await res.json()).toEqual({ detected: false, expired: true });
    expect(getChannel).not.toHaveBeenCalled();
  });
});

describe('disconnecting a group', () => {
  it('404s when the organisation has no Telegram connection', async () => {
    const res = await app.request('/t/channels/chan-1', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });

  it('404s when the channel is not under that connection', async () => {
    findConnection.mockResolvedValueOnce({ id: 'conn-1' });
    const res = await app.request('/t/channels/chan-1', { method: 'DELETE' });
    expect(res.status).toBe(404);
    expect(markChannelDisconnected).not.toHaveBeenCalled();
  });

  it('marks the channel disconnected', async () => {
    findConnection.mockResolvedValueOnce({ id: 'conn-1' });
    getChannel.mockResolvedValueOnce({ id: 'chan-1', platformConnectionId: 'conn-1' });
    const res = await app.request('/t/channels/chan-1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(markChannelDisconnected).toHaveBeenCalledWith(expect.anything(), 'chan-1');
  });
});

describe('plan-gated settings', () => {
  it('refuses a custom bot below Scale', async () => {
    const res = await app.request('/t/connect-custom-bot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botToken: 'x' }),
    });
    expect(res.status).toBe(403);
  });

  it('refuses reading bot branding below Growth', async () => {
    const res = await app.request('/t/branding');
    expect(res.status).toBe(403);
  });

  it('returns saved bot branding on Growth', async () => {
    getOrgPlan.mockResolvedValueOnce('growth');
    findConnection.mockResolvedValueOnce({ id: 'conn-1', meta: { brandDisplayName: 'Acme', brandAboutText: 'Hi' } });
    const res = await app.request('/t/branding');
    expect(await res.json()).toEqual({ displayName: 'Acme', aboutText: 'Hi' });
  });

  it('saves bot branding into the connection meta on Growth', async () => {
    getOrgPlan.mockResolvedValueOnce('growth');
    findConnection.mockResolvedValueOnce({ id: 'conn-1', meta: { other: 'keep' } });
    const res = await app.request('/t/branding', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Acme', aboutText: 'Hi' }),
    });
    expect(res.status).toBe(200);
    expect(updateConnectionMeta).toHaveBeenCalledWith(expect.anything(), 'conn-1', 'org-1', {
      other: 'keep',
      brandDisplayName: 'Acme',
      brandAboutText: 'Hi',
    });
  });
});

describe('connections list', () => {
  it('lists the organisation’s connections with their channels', async () => {
    listConnectionSummaries.mockResolvedValueOnce([{ id: 'conn-1', name: '@bot', meta: {} }]);
    listChannelSummaries.mockResolvedValueOnce([{ id: 'chan-1', name: 'Group', env: 'live', externalId: '-100' }]);
    const res = await app.request('/t/connections');
    expect(await res.json()).toEqual({
      connections: [
        {
          id: 'conn-1',
          name: '@bot',
          meta: {},
          channels: [{ id: 'chan-1', name: 'Group', env: 'live', externalId: '-100' }],
        },
      ],
    });
  });
});
