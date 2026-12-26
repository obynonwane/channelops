/**
 * Server-side requests to an address a customer typed must never reach our own network.
 * The global fetch is stubbed and must stay untouched: every one of these calls goes through safeFetch.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';

const fetchMock = vi.fn();
const getAgentTrigger = vi.fn();
const getOutboundWebhook = vi.fn();
const getEndpointMonitor = vi.fn();

vi.mock('bullmq', () => ({
  Queue: class {
    add = vi.fn();
  },
}));
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_owner');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canSeeSpace: async () => true,
  canManageSpace: async () => true,
}));
vi.mock('../repositories/agent-trigger-rules.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAgentTrigger,
  markAgentTriggerFired: vi.fn(),
}));
vi.mock('../repositories/outbound-webhooks.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOutboundWebhook,
  markOutboundWebhookTriggered: vi.fn(),
}));
vi.mock('../repositories/endpoint-monitor-mappings.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getEndpointMonitor,
}));

const { agentTriggersRoute } = await import('../routes/agent-triggers.js');
const { webhooksRoute } = await import('../routes/webhooks.js');
const { endpointMonitorsRoute } = await import('../routes/endpoint-monitors.js');
const { connectMattermostServer } = await import('../services/mattermost-connector.js');
const { connectRocketchatServer } = await import('../services/rocketchat-connector.js');
const { connectDiscordWebhook, isDiscordWebhookUrl } = await import('../services/discord-connector.js');

const app = new Hono()
  .route('/triggers', agentTriggersRoute)
  .route('/webhooks', webhooksRoute)
  .route('/monitors', endpointMonitorsRoute);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const PRIVATE = ['https://127.0.0.1/hook', 'https://169.254.169.254/latest/meta-data/', 'https://10.0.0.5/hook'];

describe('test sends from the customer-facing routes', () => {
  it.each(PRIVATE)('an agent trigger test does not call %s', async (url) => {
    getAgentTrigger.mockResolvedValue({ id: 't', source: 'x', webhookUrl: url, webhookSecret: 's' });
    const res = await app.request('/triggers/00000000-0000-4000-8000-000000000001/test', { method: 'POST' });
    expect(JSON.stringify(await res.json())).toMatch(/not allowed/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(PRIVATE)('an outbound webhook test does not call %s', async (url) => {
    getOutboundWebhook.mockResolvedValue({ id: 'w', url, secret: 's' });
    const res = await app.request('/webhooks/00000000-0000-4000-8000-000000000001/test', { method: 'POST' });
    expect(JSON.stringify(await res.json())).toMatch(/not allowed/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([...PRIVATE, 'http://127.0.0.1:8080/health', 'http://169.254.169.254/'])(
    'a monitor test does not call %s',
    async (url) => {
      getEndpointMonitor.mockResolvedValue({
        id: 'm',
        url,
        method: 'GET',
        timeoutMs: 2000,
        expectedStatus: 200,
        authType: 'none',
        checkType: 'status_code',
      });
      const res = await app.request('/monitors/00000000-0000-4000-8000-000000000001/test', { method: 'POST' });
      expect(JSON.stringify(await res.json())).toMatch(/not allowed/);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

describe('connectors that take a server address', () => {
  const db = {} as never;
  it.each(['https://127.0.0.1', 'https://169.254.169.254', 'https://10.1.2.3:8065'])(
    'Mattermost does not call %s',
    async (serverUrl) => {
      await expect(
        connectMattermostServer(db, {
          orgId: 'o',
          audienceIds: ['a'],
          spaceId: 'space-1',
          assignedBy: 'user-1',
          serverUrl,
          botToken: 't',
          channelId: 'c',
          channelName: 'n',
        }),
      ).rejects.toThrow(/not allowed/);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(['https://127.0.0.1', 'https://192.168.0.9:3000'])('Rocket.Chat does not call %s', async (serverUrl) => {
    await expect(
      connectRocketchatServer(db, {
        orgId: 'o',
        serverUrl,
        userId: 'u',
        authToken: 't',
        channelId: 'c',
        channelName: 'n',
      } as never),
    ).rejects.toThrow(/not allowed/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Discord calls only Discord’s own webhook addresses', async () => {
    expect(isDiscordWebhookUrl('https://discord.com/api/webhooks/1/abc')).toBe(true);
    for (const url of [
      'https://127.0.0.1/api/webhooks/1/abc',
      'https://discord.com.evil.example/api/webhooks/1/abc',
      'https://169.254.169.254/latest/meta-data/',
      'http://discord.com/api/webhooks/1/abc',
      'https://discord.com/somewhere/else',
    ]) {
      expect(isDiscordWebhookUrl(url)).toBe(false);
      await expect(
        connectDiscordWebhook(db, url, 'org-1', { audienceIds: ['a'], spaceId: 'space-1', assignedBy: 'user-1' }),
      ).rejects.toThrow(/Discord webhook address/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
