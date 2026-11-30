import { describe, it, expect, vi, beforeEach } from 'vitest';

const findMonitoredChannelsAcrossOrgs = vi.fn();
const getPlatformConnectionMetaAcrossOrgs = vi.fn();
const ingestMessage = vi.fn();

vi.stubEnv('BETTER_AUTH_SECRET', 'test-key-for-webhook-secrets');

vi.mock('../repositories/channels.js', () => ({ findMonitoredChannelsAcrossOrgs }));
vi.mock('../repositories/platform-connections.js', () => ({
  getPlatformConnection: vi.fn(),
  getPlatformConnectionsByOrg: vi.fn(),
  deletePlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn(),
  getPlatformConnectionMetaAcrossOrgs,
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));
vi.mock('../services/mattermost-connector.js', () => ({ connectMattermostServer: vi.fn() }));
vi.mock('../services/rocketchat-connector.js', () => ({ connectRocketchatServer: vi.fn() }));
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({ orgContext: vi.fn() }));

const { newWebhookSecret } = await import('../services/webhook-secret.js');

const orgA = newWebhookSecret();
const orgB = newWebhookSecret();
const metaOf = (w: { stored: string }) => ({ webhookSecret: w.stored });

const mattermostBody = (channelId: string, token: string) =>
  new URLSearchParams({ text: 'hello', channel_id: channelId, user_id: 'u1', post_id: 'p1', token }).toString();
const rocketBody = (channelId: string, token: string) =>
  JSON.stringify({ text: 'hello', channel_id: channelId, user_id: 'u1', message_id: 'm1', user_name: 'dana', token });

describe.each([
  ['mattermost', async (b: string) => (await import('../routes/connectors/mattermost.js')).handleMattermostInbound(b)],
  ['rocketchat', async (b: string) => (await import('../routes/connectors/rocketchat.js')).handleRocketchatInbound(b)],
] as const)('inbound %s webhook', (platform, handle) => {
  const body = platform === 'mattermost' ? mattermostBody : rocketBody;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    getPlatformConnectionMetaAcrossOrgs.mockImplementation(async (_db, id: string) =>
      id === 'conn-a' ? metaOf(orgA) : id === 'conn-b' ? metaOf(orgB) : { token: 'bot-token-only' },
    );
  });

  it('stores the message under the one organisation whose secret the request carries', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([
      { id: 'c-b', orgId: 'org-b', platformConnectionId: 'conn-b' },
    ]);
    expect(await handle(body('ch-1', orgB.secret))).toBe(true);
    expect(findMonitoredChannelsAcrossOrgs).toHaveBeenCalledWith(expect.anything(), platform, 'ch-1');
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({
      orgId: 'org-b',
      platform,
      externalChannelId: 'ch-1',
      body: 'hello',
    });
  });

  it('rejects a request with no secret and stores nothing', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([
      { id: 'c-b', orgId: 'org-b', platformConnectionId: 'conn-b' },
    ]);
    expect(await handle(body('ch-1', ''))).toBe(false);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it("rejects a request with the wrong secret, including another organisation's", async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValue([{ id: 'c-b', orgId: 'org-b', platformConnectionId: 'conn-b' }]);
    expect(await handle(body('ch-1', 'not-the-secret'))).toBe(false);
    expect(await handle(body('ch-1', orgA.secret))).toBe(false);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('rejects a connection that has no secret yet (made before secrets existed)', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([
      { id: 'c-old', orgId: 'org-old', platformConnectionId: 'conn-old' },
    ]);
    expect(await handle(body('ch-1', orgA.secret))).toBe(false);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('rejects a channel nobody monitors, the same way as a wrong secret', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([]);
    expect(await handle(body('ch-1', orgA.secret))).toBe(false);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('uses the secret to pick the organisation when two claim the same channel id', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([
      { id: 'c-a', orgId: 'org-a', platformConnectionId: 'conn-a' },
      { id: 'c-b', orgId: 'org-b', platformConnectionId: 'conn-b' },
    ]);
    expect(await handle(body('ch-1', orgA.secret))).toBe(true);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({ orgId: 'org-a' });
  });

  it('drops a message when two organisations share both the channel id and the secret', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([
      { id: 'c-a', orgId: 'org-a', platformConnectionId: 'conn-a' },
      { id: 'c-a2', orgId: 'org-a2', platformConnectionId: 'conn-a' },
    ]);
    expect(await handle(body('ch-1', orgA.secret))).toBe(false);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ignores a payload with no text or channel without looking anything up', async () => {
    expect(await handle(platform === 'mattermost' ? 'text=&channel_id=' : JSON.stringify({}))).toBe(true);
    expect(findMonitoredChannelsAcrossOrgs).not.toHaveBeenCalled();
    expect(ingestMessage).not.toHaveBeenCalled();
  });
});

describe('webhook secret', () => {
  it('generates a different secret each time and stores it encrypted', () => {
    const a = newWebhookSecret();
    const b = newWebhookSecret();
    expect(a.secret).not.toBe(b.secret);
    expect(a.stored).not.toContain(a.secret);
  });
});
