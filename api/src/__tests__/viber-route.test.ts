import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { Hono } from 'hono';

const findMany = vi.fn();
const ingestMessage = vi.fn();
const connectViberBot = vi.fn();
const getPlatformConnectionsByOrg = vi.fn();
const disconnectViberConnection = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({ query: { platformConnections: { findMany } } }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_admin');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../lib/secrets.js', () => ({
  decryptSecret: (s: string) => {
    if (s === 'broken') throw new Error('bad ciphertext');
    return s.replace(/^enc:/, '');
  },
}));
vi.mock('../services/viber-connector.js', () => ({ connectViberBot, disconnectViberConnection }));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformConnectionsByOrg,
}));

const { viberRoute } = await import('../routes/connectors/viber.js');
const app = new Hono().route('/api/connectors/viber', viberRoute);

const message = {
  event: 'message',
  sender: { id: 'V1', name: 'Dana' },
  message: { type: 'text', text: 'hello' },
  message_token: 'tok-1',
};
const sign = (token: string, body: string) => createHmac('sha256', token).update(body).digest('hex');
const webhook = (payload: unknown, signature = '') => {
  const raw = JSON.stringify(payload);
  return app.request('/api/connectors/viber/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(signature && { 'x-viber-content-signature': signature }) },
    body: raw,
  });
};
const signedFor = (token: string) => sign(token, JSON.stringify(message));

beforeEach(() => {
  vi.resetAllMocks();
  ingestMessage.mockResolvedValue(undefined);
  findMany.mockResolvedValue([
    { id: 'c-1', orgId: 'org-1', meta: { token: 'enc:token-one' } },
    { id: 'c-2', orgId: 'org-2', meta: { token: 'enc:token-two' } },
  ]);
});

describe('connections', () => {
  it('connects a bot, lists and removes connections', async () => {
    connectViberBot.mockResolvedValueOnce({ connectionId: 'c-1', webhookRegistered: false });
    const res = await app.request('/api/connectors/viber/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botToken: 't', botName: 'Acme' }),
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { message: string }).message).toContain('APP_URL');
    getPlatformConnectionsByOrg.mockResolvedValueOnce([{ id: 'c-1' }]);
    expect(await (await app.request('/api/connectors/viber/connections')).json()).toEqual({
      connections: [{ id: 'c-1' }],
    });
    disconnectViberConnection.mockResolvedValueOnce('not_found');
    expect((await app.request('/api/connectors/viber/connections/c-9', { method: 'DELETE' })).status).toBe(404);
    disconnectViberConnection.mockResolvedValueOnce({ webhookRemoved: true });
    const removed = await app.request('/api/connectors/viber/connections/c-1', { method: 'DELETE' });
    expect(await removed.json()).toEqual({ ok: true, webhookRemoved: true });
  });
});

describe('webhook', () => {
  it('attributes the message to the organisation whose bot token signed it', async () => {
    await webhook(message, signedFor('token-two'));
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({
      orgId: 'org-2',
      platform: 'viber',
      externalChannelId: 'V1',
      externalMsgId: 'tok-1',
      senderName: 'Dana',
      body: 'hello',
    });
  });

  it('drops a message that no connection signed, or that has no signature', async () => {
    expect((await webhook(message, signedFor('someone-else'))).status).toBe(200);
    expect((await webhook(message)).status).toBe(200);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('skips connections without a token or whose token cannot be decrypted', async () => {
    findMany.mockResolvedValue([
      { id: 'c-0', orgId: 'org-0', meta: {} },
      { id: 'c-x', orgId: 'org-x', meta: { token: 'broken' } },
      { id: 'c-1', orgId: 'org-1', meta: { token: 'enc:token-one' } },
    ]);
    await webhook(message, signedFor('token-one'));
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({ orgId: 'org-1' });
  });

  it('ignores events that are not text messages, without reading connections', async () => {
    expect((await webhook({ event: 'delivered' })).status).toBe(200);
    expect((await webhook({ ...message, message: { type: 'picture' } })).status).toBe(200);
    expect(findMany).not.toHaveBeenCalled();
    expect(ingestMessage).not.toHaveBeenCalled();
  });
});
