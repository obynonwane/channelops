/**
 * A bot of the organisation's own (connected with its token, or managed by ChannelOps): the token is saved encrypted,
 * its webhook is registered with its own secret, and its updates only act for its own organisation.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-custom-bot-tests');
vi.stubEnv('APP_URL', 'https://api.example.com');

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const findConnection = vi.fn();
const createConnection = vi.fn();
const renameConnection = vi.fn();
const deleteConnection = vi.fn();
const getConnection = vi.fn();
const getTelegramConnection = vi.fn();
const listConnectionSummaries = vi.fn();
const updateConnectionMeta = vi.fn();
const upsertChannel = vi.fn();
const findMonitored = vi.fn();
const listChannelsOnPlatform = vi.fn();
const markChannelDisconnected = vi.fn();
const listConnectionChannels = vi.fn();
const upsertChannelHealth = vi.fn();
const ingestMessage = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findConnectionForPlatform: findConnection,
  findTelegramBotConnection: findConnection,
  createPlatformConnection: createConnection,
  renamePlatformConnectionWithMeta: renameConnection,
  deletePlatformConnection: deleteConnection,
  getPlatformConnection: getConnection,
  getTelegramConnectionAcrossOrgs: getTelegramConnection,
  listConnectionSummariesByOrg: listConnectionSummaries,
  updatePlatformConnectionMeta: updateConnectionMeta,
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  upsertChannel,
  findMonitoredChannelsAcrossOrgs: findMonitored,
  listChannelsOnPlatformAcrossOrgs: listChannelsOnPlatform,
  markChannelDisconnected,
  upsertChannelHealth,
}));
vi.mock('../repositories/connection-channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listConnectionChannelsPage: listConnectionChannels,
  countChannelsByConnection: async () => new Map(),
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserContact: vi.fn().mockResolvedValue({ email: 'op@example.com' }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_admin');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAddRequest: async () => ({
    ok: true,
    placement: { spaceId: 'space-1', assignedBy: 'user-1', audienceIds: ['aud-1'] },
  }),
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));

const { telegramRoute } = await import('../routes/connectors/telegram.js');
const { customBotMeta, createInviteSession } = await import('../services/telegram-connector.js');
const { decryptSecret } = await import('../lib/secrets.js');
const app = new Hono().route('/t', telegramRoute);

const CONN_ID = '11111111-1111-4111-8111-111111111111';
const BOT_TOKEN = '123456:OWN-BOT-TOKEN';
const WEBHOOK_SECRET = 'own-bot-webhook-secret';
const SECRET_HEADER = 'x-telegram-bot-api-secret-token';

const ok = (result: Record<string, unknown> = {}) => ({ json: async () => ({ ok: true, result }) });
const fetchedUrls = () => mockFetch.mock.calls.map((c) => String(c[0]));
const fetchedBodies = () => mockFetch.mock.calls.map((c) => String((c[1] as RequestInit | undefined)?.body ?? ''));
const ownMeta = () => customBotMeta('AcmeBot', BOT_TOKEN, WEBHOOK_SECRET, { botDisplayName: 'Acme' });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(`/t${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

beforeAll(() => {
  expect(decryptSecret(ownMeta()['token'] as string)).toBe(BOT_TOKEN);
});

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockResolvedValue(ok({ username: 'AcmeBot' }));
  findConnection.mockResolvedValue(undefined);
  createConnection.mockResolvedValue({ id: CONN_ID });
  deleteConnection.mockResolvedValue(true);
  upsertChannel.mockResolvedValue({ id: 'chan-1', name: 'Group' });
  getTelegramConnection.mockResolvedValue({ id: CONN_ID, orgId: 'org-1', meta: ownMeta() });
  findMonitored.mockResolvedValue([]);
  listChannelsOnPlatform.mockResolvedValue([]);
  listConnectionSummaries.mockResolvedValue([]);
  listConnectionChannels.mockResolvedValue({ rows: [] });
});
afterEach(() => vi.clearAllMocks());

describe('POST /connect-custom-bot', () => {
  it('saves the token encrypted and registers the bot webhook with its own secret', async () => {
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });

    expect(res.status).toBe(201);
    const meta = createConnection.mock.calls[0]![1].meta as Record<string, string>;
    expect(meta['token']).not.toContain(BOT_TOKEN);
    expect(decryptSecret(meta['token']!)).toBe(BOT_TOKEN);
    expect(meta['sharedBot']).toBe(false);

    const idx = fetchedUrls().findIndex((u) => u.includes(`bot${BOT_TOKEN}/setWebhook`));
    expect(idx).toBeGreaterThan(-1);
    const hook = JSON.parse(fetchedBodies()[idx]!) as Record<string, unknown>;
    expect(hook['url']).toBe(`https://api.example.com/webhooks/telegram/${CONN_ID}`);
    expect(hook['secret_token']).toBe(decryptSecret(meta['webhookSecret']!));
  });

  it('adds a second bot beside the first: it looks the bot up by its own name, not by the platform', async () => {
    findConnection.mockResolvedValueOnce(undefined);
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });
    expect(res.status).toBe(201);
    expect(findConnection).toHaveBeenCalledWith(expect.anything(), 'org-1', 'AcmeBot');
    expect(createConnection).toHaveBeenCalledTimes(1);
    expect(renameConnection).not.toHaveBeenCalled();
  });

  it('never returns the token or the webhook secret', async () => {
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });
    const text = await res.text();
    expect(text).not.toContain(BOT_TOKEN);
    expect(text).not.toContain('webhookSecret');
    expect(JSON.parse(text)).toEqual({ connectionId: CONN_ID, botUsername: 'AcmeBot' });
  });

  it('removes the connection and answers 502 when Telegram refuses the webhook', async () => {
    mockFetch.mockResolvedValueOnce(ok({ username: 'AcmeBot' })).mockResolvedValueOnce({
      json: async () => ({ ok: false, description: 'bad webhook: HTTPS url must be provided' }),
    });
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });
    expect(res.status).toBe(502);
    expect(deleteConnection).toHaveBeenCalledWith({}, CONN_ID, 'org-1');
    expect(await res.text()).not.toContain(BOT_TOKEN);
  });

  it('answers 400 and saves nothing for a token Telegram rejects', async () => {
    mockFetch.mockResolvedValueOnce({ json: async () => ({ ok: false }) });
    const res = await post('/connect-custom-bot', { botToken: 'nope' });
    expect(res.status).toBe(400);
    expect(createConnection).not.toHaveBeenCalled();
    expect(fetchedUrls().some((u) => u.includes('setWebhook'))).toBe(false);
  });

  it('replaces the saved token of an existing connection and keeps its other settings', async () => {
    findConnection.mockResolvedValue({
      id: CONN_ID,
      meta: { sharedBot: true, brandDisplayName: 'Acme', customBotToken: 'old' },
    });
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });
    expect(res.status).toBe(201);
    const meta = renameConnection.mock.calls[0]![4] as Record<string, unknown>;
    expect(meta['brandDisplayName']).toBe('Acme');
    expect(meta['customBotToken']).toBeUndefined();
    expect(meta['sharedBot']).toBe(false);
  });
});

describe('POST /webhook/:connectionId', () => {
  const group = (text: string) => ({
    message: { message_id: 9, text, chat: { id: -1001, title: 'Partners', type: 'supergroup' }, from: { id: 5 } },
  });

  it('refuses a wrong secret, an unknown connection and a malformed id', async () => {
    expect((await post(`/webhook/${CONN_ID}`, group('hi'), { [SECRET_HEADER]: 'wrong' })).status).toBe(401);
    expect((await post(`/webhook/${CONN_ID}`, group('hi'))).status).toBe(401);
    getTelegramConnection.mockResolvedValue(undefined);
    expect((await post(`/webhook/${CONN_ID}`, group('hi'), { [SECRET_HEADER]: WEBHOOK_SECRET })).status).toBe(401);
    expect((await post('/webhook/not-a-uuid', group('hi'), { [SECRET_HEADER]: WEBHOOK_SECRET })).status).toBe(401);
    expect(upsertChannel).not.toHaveBeenCalled();
  });

  it("links a group to the bot's connection when the invite code is the organisation's own", async () => {
    const code = createInviteSession('org-1', null, null, null, ['aud-1']);
    const res = await post(`/webhook/${CONN_ID}`, group(`/start ${code}`), { [SECRET_HEADER]: WEBHOOK_SECRET });

    expect(res.status).toBe(200);
    expect(upsertChannel).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orgId: 'org-1',
        platformConnectionId: CONN_ID,
        externalId: '-1001',
        platform: 'telegram',
      }),
      { audienceIds: ['aud-1'] },
    );
    expect(fetchedUrls().some((u) => u.includes(`bot${BOT_TOKEN}/sendMessage`))).toBe(true);
  });

  it('accepts /connect with the code too', async () => {
    const code = createInviteSession('org-1', null, null, null, ['aud-1']);
    await post(`/webhook/${CONN_ID}`, group(`/connect ${code}`), { [SECRET_HEADER]: WEBHOOK_SECRET });
    expect(upsertChannel).toHaveBeenCalledTimes(1);
  });

  it('ignores an invite code that belongs to another organisation', async () => {
    const code = createInviteSession('org-2', null);
    await post(`/webhook/${CONN_ID}`, group(`/start ${code}`), { [SECRET_HEADER]: WEBHOOK_SECRET });
    expect(upsertChannel).not.toHaveBeenCalled();
  });

  it('does not link a group just because the bot was added to it', async () => {
    createInviteSession('org-1', null);
    await post(
      `/webhook/${CONN_ID}`,
      { my_chat_member: { chat: { id: -1002, title: 'Other' }, new_chat_member: { status: 'administrator' } } },
      { [SECRET_HEADER]: WEBHOOK_SECRET },
    );
    expect(upsertChannel).not.toHaveBeenCalled();
  });

  it('reads messages only for channels of this bot', async () => {
    findMonitored.mockResolvedValue([
      { id: 'c-other', orgId: 'org-9', platformConnectionId: 'someone-elses-connection' },
    ]);
    await post(`/webhook/${CONN_ID}`, group('hello'), { [SECRET_HEADER]: WEBHOOK_SECRET });
    expect(ingestMessage).not.toHaveBeenCalled();

    findMonitored.mockResolvedValue([{ id: 'c-own', orgId: 'org-1', platformConnectionId: CONN_ID }]);
    await post(`/webhook/${CONN_ID}`, group('hello'), { [SECRET_HEADER]: WEBHOOK_SECRET });
    expect(ingestMessage).toHaveBeenCalledWith({}, expect.objectContaining({ orgId: 'org-1', body: 'hello' }));
  });

  it("marks only this bot's channel disconnected when the bot is removed", async () => {
    listChannelsOnPlatform.mockResolvedValue([
      { id: 'c-own', platformConnectionId: CONN_ID },
      { id: 'c-other', platformConnectionId: 'someone-elses-connection' },
    ]);
    await post(
      `/webhook/${CONN_ID}`,
      { my_chat_member: { chat: { id: -1001 }, new_chat_member: { status: 'kicked' } } },
      { [SECRET_HEADER]: WEBHOOK_SECRET },
    );
    expect(markChannelDisconnected).toHaveBeenCalledTimes(1);
    expect(markChannelDisconnected).toHaveBeenCalledWith({}, 'c-own');
  });
});

describe("connections, invite, branding and disconnect with a bot of the organisation's own", () => {
  it('GET /connections never shows the token or the webhook secret', async () => {
    listConnectionSummaries.mockResolvedValue([{ id: CONN_ID, name: '@AcmeBot', meta: ownMeta() }]);
    const res = await app.request('/t/connections');
    const text = await res.text();
    expect(text).not.toContain('"token"');
    expect(text).not.toContain('webhookSecret');
    expect(text).not.toContain('customBotToken');
    expect(JSON.parse(text).connections[0].meta.botUsername).toBe('AcmeBot');
  });

  it("POST /invite names the organisation's own bot and does not need the shared one", async () => {
    findConnection.mockResolvedValue({ id: CONN_ID, meta: ownMeta() });
    const res = await post('/invite', { audiences: ['Partners'] });
    const body = (await res.json()) as { botUsername: string; startgroupLink: string };
    expect(body.botUsername).toBe('AcmeBot');
    expect(body.startgroupLink).toContain('t.me/AcmeBot?startgroup=');
    expect(mockFetch.mock.calls.map((c) => String(c[0])).filter((u) => u.endsWith('/getMe'))).toEqual([]);
  });

  it("PATCH /branding renames the organisation's own bot with its own token", async () => {
    findConnection.mockResolvedValue({ id: CONN_ID, meta: ownMeta() });
    const res = await app.request('/t/branding', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Acme Ops', aboutText: 'Hi' }),
    });
    expect(res.status).toBe(200);
    expect(fetchedUrls().some((u) => u.includes(`bot${BOT_TOKEN}/setMyName`))).toBe(true);
  });

  it('PATCH /branding does not rename the shared bot for everyone', async () => {
    findConnection.mockResolvedValue({ id: CONN_ID, meta: { sharedBot: true } });
    const res = await app.request('/t/branding', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Acme Ops', aboutText: 'Hi' }),
    });
    expect(res.status).toBe(200);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(updateConnectionMeta).toHaveBeenCalled();
  });

  it('DELETE /connections/:id removes the bot webhook and the connection', async () => {
    getConnection.mockResolvedValue({ id: CONN_ID, platform: 'telegram', meta: ownMeta() });
    const res = await app.request(`/t/connections/${CONN_ID}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(fetchedUrls().some((u) => u.includes(`bot${BOT_TOKEN}/deleteWebhook`))).toBe(true);
    expect(deleteConnection).toHaveBeenCalledWith({}, CONN_ID, 'org-1');
  });

  it('DELETE /connections/:id still disconnects when Telegram cannot be reached', async () => {
    getConnection.mockResolvedValue({ id: CONN_ID, platform: 'telegram', meta: ownMeta() });
    mockFetch.mockRejectedValue(new Error('network'));
    const res = await app.request(`/t/connections/${CONN_ID}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(deleteConnection).toHaveBeenCalled();
  });

  it('DELETE /connections/:id answers 404 for a connection of another platform', async () => {
    getConnection.mockResolvedValue({ id: CONN_ID, platform: 'slack', meta: {} });
    const res = await app.request(`/t/connections/${CONN_ID}`, { method: 'DELETE' });
    expect(res.status).toBe(404);
    expect(deleteConnection).not.toHaveBeenCalled();
  });
});

describe('failures around an own bot', () => {
  const group = (text: string) => ({
    message: { message_id: 9, text, chat: { id: -1001, title: 'Partners', type: 'supergroup' }, from: { id: 5 } },
  });
  const OLD_META = { sharedBot: true, brandDisplayName: 'Acme' };

  it('answers 200 for an update it could not handle, so Telegram does not redeliver it', async () => {
    upsertChannel.mockRejectedValueOnce(new Error('database error'));
    const code = createInviteSession('org-1', null);
    const res = await post(`/webhook/${CONN_ID}`, group(`/start ${code}`), { [SECRET_HEADER]: WEBHOOK_SECRET });
    expect(res.status).toBe(200);
  });

  it('answers 400 for a body that is not JSON', async () => {
    const res = await app.request(`/t/webhook/${CONN_ID}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SECRET_HEADER]: WEBHOOK_SECRET },
      body: 'not json',
    });
    expect(res.status).toBe(400);
  });

  it('saves the new settings before registering the webhook, so a failed save leaves no webhook behind', async () => {
    findConnection.mockResolvedValue({ id: CONN_ID, name: 'Telegram', meta: OLD_META });
    renameConnection.mockRejectedValueOnce(new Error('database error'));
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(fetchedUrls().some((u) => u.includes('setWebhook'))).toBe(false);
  });

  it('puts the earlier settings back when Telegram refuses the webhook for an existing connection', async () => {
    findConnection.mockResolvedValue({ id: CONN_ID, name: 'Telegram', meta: OLD_META });
    mockFetch.mockResolvedValueOnce(ok({ username: 'AcmeBot' })).mockResolvedValueOnce({
      json: async () => ({ ok: false, description: 'bad webhook' }),
    });
    const res = await post('/connect-custom-bot', { botToken: BOT_TOKEN });
    expect(res.status).toBe(502);
    const last = renameConnection.mock.calls.at(-1)!;
    expect(last[3]).toBe('Telegram');
    expect(last[4]).toEqual(OLD_META);
  });

  it("deletes the old bot's webhook when the own bot is replaced by another", async () => {
    findConnection.mockResolvedValue({ id: CONN_ID, name: '@OldBot', meta: ownMeta() });
    const res = await post('/connect-custom-bot', { botToken: '999:NEW-BOT-TOKEN' });
    expect(res.status).toBe(201);
    expect(fetchedUrls().some((u) => u.includes(`bot${BOT_TOKEN}/deleteWebhook`))).toBe(true);
  });

  it('marks the groups it keeps as disconnected, because the shared bot is not in them', async () => {
    getConnection.mockResolvedValue({ id: CONN_ID, platform: 'telegram', meta: ownMeta() });
    listConnectionChannels.mockResolvedValue({
      rows: [
        { id: 'chan-1', sortKey: 'a' },
        { id: 'chan-2', sortKey: 'b' },
      ],
    });
    const res = await app.request(`/t/connections/${CONN_ID}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(upsertChannelHealth).toHaveBeenCalledWith({}, 'chan-1', 'disconnected');
    expect(upsertChannelHealth).toHaveBeenCalledWith({}, 'chan-2', 'disconnected');
  });
});
