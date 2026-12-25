import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { Hono } from 'hono';

const findMany = vi.fn();
const findMonitored = vi.fn();
const ingestMessage = vi.fn();
const connectLineChannel = vi.fn();
const getPlatformConnectionsByOrg = vi.fn();
const disconnectConnectionAtomically = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: { platformConnections: { findMany } } }) }));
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
  resolveAudienceChoice: async () => ({
    ok: true,
    choice: { ids: ['aud-1'], byChannel: new Map<string, string[]>(), spaceId: 'space-1', assignedBy: 'user-1' },
  }),
}));
vi.mock('../services/line-connector.js', () => ({ connectLineChannel }));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformConnectionsByOrg,
  disconnectConnectionAtomically,
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findMonitoredChannelsAcrossOrgs: findMonitored,
}));

const { lineRoute } = await import('../routes/connectors/line.js');
const app = new Hono().route('/api/connectors/line', lineRoute);

const sign = (payload: unknown) => createHmac('sha256', 'secret').update(JSON.stringify(payload)).digest('base64');
const webhook = (payload: unknown, headers: Record<string, string> = { 'x-line-signature': sign(payload) }) =>
  app.request('/api/connectors/line/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  });
const textEvent = (text: string, source: Record<string, string> = { userId: 'U1' }) => ({
  type: 'message',
  webhookEventId: 'evt-1',
  source,
  message: { type: 'text', text },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('LINE_CHANNEL_SECRET', 'secret');
  findMonitored.mockResolvedValue([{ id: 'ch-1', orgId: 'org-1', platformConnectionId: 'c-1' }]);
  findMany.mockResolvedValue([
    { id: 'c-1', orgId: 'org-1', platform: 'line' },
    { id: 'c-2', orgId: 'org-2', platform: 'line' },
  ]);
  ingestMessage.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('connections', () => {
  it('connects a channel and says whether the webhook was registered', async () => {
    connectLineChannel.mockResolvedValueOnce({ connectionId: 'c-1', channelId: 'ch-1', webhookRegistered: true });
    const res = await app.request('/api/connectors/line/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelAccessToken: 't', channelName: 'Acme', chatId: 'C1', audiences: ['Partners'] }),
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { message: string }).message).toContain('webhook registered');
    expect(connectLineChannel).toHaveBeenCalledWith(expect.anything(), {
      orgId: 'org-1',
      channelAccessToken: 't',
      channelName: 'Acme',
      chatId: 'C1',
      spaceId: 'space-1',
      assignedBy: 'user-1',
      audienceIds: ['aud-1'],
      env: 'live',
    });
    connectLineChannel.mockRejectedValueOnce(new Error('bad token'));
    const failed = await app.request('/api/connectors/line/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelAccessToken: 't', channelName: 'Acme', chatId: 'C1', audiences: ['Partners'] }),
    });
    expect(failed.status).toBe(400);
  });

  it("lists and removes the organisation's connections", async () => {
    getPlatformConnectionsByOrg.mockResolvedValueOnce([{ id: 'c-1' }]);
    expect(await (await app.request('/api/connectors/line/connections')).json()).toEqual({
      connections: [{ id: 'c-1' }],
    });
    expect(getPlatformConnectionsByOrg).toHaveBeenCalledWith(expect.anything(), 'org-1', 'line');
    disconnectConnectionAtomically.mockResolvedValueOnce('not_found');
    expect((await app.request('/api/connectors/line/connections/c-9', { method: 'DELETE' })).status).toBe(404);
    disconnectConnectionAtomically.mockResolvedValueOnce('deleted');
    expect((await app.request('/api/connectors/line/connections/c-1', { method: 'DELETE' })).status).toBe(200);
  });
});

describe('webhook', () => {
  it('checks the signature when a channel secret is configured', async () => {
    const body = { events: [textEvent('hi')] };
    expect((await webhook(body, { 'x-line-signature': 'nope' })).status).toBe(401);
    expect((await webhook(body, {})).status).toBe(401);
    expect(ingestMessage).not.toHaveBeenCalled();
    expect((await webhook(body)).status).toBe(200);
    expect(ingestMessage).toHaveBeenCalledTimes(1);
  });

  it('refuses every event when no channel secret is configured, so an unsigned event cannot be forged', async () => {
    vi.stubEnv('LINE_CHANNEL_SECRET', '');
    const res = await webhook({ events: [textEvent('hi')] }, {});
    expect(res.status).toBe(503);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('attributes the message to the organisation that owns the channel, not the first LINE connection', async () => {
    findMonitored.mockResolvedValueOnce([{ id: 'ch-2', orgId: 'org-2', platformConnectionId: 'c-2' }]);
    await webhook({ events: [textEvent('hello', { groupId: 'G2', userId: 'U1' })] });
    expect(findMonitored).toHaveBeenCalledWith(expect.anything(), 'line', 'G2');
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({ orgId: 'org-2' });
  });

  it('drops a message when two organisations monitor the same chat, since it cannot tell whose it is', async () => {
    findMonitored.mockResolvedValueOnce([
      { id: 'ch-1', orgId: 'org-1', platformConnectionId: 'c-1' },
      { id: 'ch-2', orgId: 'org-2', platformConnectionId: 'c-2' },
    ]);
    await webhook({ events: [textEvent('hello', { groupId: 'G1', userId: 'U1' })] });
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('does nothing for a payload with no events', async () => {
    expect((await webhook({ events: [] })).status).toBe(200);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ingests a text message once, using the group, room or user id as the channel', async () => {
    await webhook({ events: [textEvent('hello', { groupId: 'G1', userId: 'U1' })] });
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({
      platform: 'line',
      externalChannelId: 'G1',
      externalMsgId: 'evt-1',
      senderId: 'U1',
      body: 'hello',
    });
  });

  it('turns a postback into a confirmation signal and skips non-text messages', async () => {
    await webhook({
      events: [
        { type: 'message', source: { userId: 'U1' }, message: { type: 'image' } },
        { type: 'postback', webhookEventId: 'evt-2', source: { userId: 'U1' }, postback: { data: 'ack:42' } },
        { type: 'postback', source: { userId: 'U1' }, postback: {} },
      ],
    });
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({ body: '[postback] ack:42' });
  });
});
