import { describe, it, expect, vi, beforeEach } from 'vitest';

const findMonitoredChannelsAcrossOrgs = vi.fn();
const ingestMessage = vi.fn();

vi.mock('../repositories/channels.js', () => ({ findMonitoredChannelsAcrossOrgs }));
vi.mock('../repositories/platform-connections.js', () => ({
  getPlatformConnectionsByOrg: vi.fn(),
  deletePlatformConnection: vi.fn(),
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));
vi.mock('../services/mattermost-connector.js', () => ({ connectMattermostServer: vi.fn() }));
vi.mock('../services/rocketchat-connector.js', () => ({ connectRocketchatServer: vi.fn() }));
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({ orgContext: vi.fn() }));

const mattermostBody = (channelId = 'ch-1') =>
  new URLSearchParams({ text: 'hello', channel_id: channelId, user_id: 'u1', post_id: 'p1' }).toString();
const rocketBody = (channelId = 'ch-1') =>
  JSON.stringify({ text: 'hello', channel_id: channelId, user_id: 'u1', message_id: 'm1', user_name: 'dana' });

describe.each([
  ['mattermost', async (b: string) => (await import('../routes/connectors/mattermost.js')).handleMattermostInbound(b)],
  ['rocketchat', async (b: string) => (await import('../routes/connectors/rocketchat.js')).handleRocketchatInbound(b)],
] as const)('inbound %s webhook attribution', (platform, handle) => {
  const body = platform === 'mattermost' ? mattermostBody : rocketBody;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('stores the message under the one organisation that monitors the channel', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([{ id: 'c-b', orgId: 'org-b' }]);
    await handle(body());
    expect(findMonitoredChannelsAcrossOrgs).toHaveBeenCalledWith(expect.anything(), platform, 'ch-1');
    expect(ingestMessage).toHaveBeenCalledTimes(1);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({
      orgId: 'org-b',
      platform,
      externalChannelId: 'ch-1',
      body: 'hello',
    });
  });

  it('ignores a message for a channel nobody monitors, and never falls back to another organisation', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([]);
    await handle(body());
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('drops a message for a channel that two organisations claim', async () => {
    findMonitoredChannelsAcrossOrgs.mockResolvedValueOnce([
      { id: 'c-a', orgId: 'org-a' },
      { id: 'c-b', orgId: 'org-b' },
    ]);
    await handle(body());
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ignores a payload with no text or channel without looking anything up', async () => {
    await handle(platform === 'mattermost' ? 'text=&channel_id=' : JSON.stringify({}));
    expect(findMonitoredChannelsAcrossOrgs).not.toHaveBeenCalled();
    expect(ingestMessage).not.toHaveBeenCalled();
  });
});
