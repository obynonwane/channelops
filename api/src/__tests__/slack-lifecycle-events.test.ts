import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'crypto';

const { teamConnections, setRevoked, channelsOfConnections, channelsOnPlatform, healthAdd } = vi.hoisted(() => ({
  teamConnections: vi.fn(),
  setRevoked: vi.fn(),
  channelsOfConnections: vi.fn(),
  channelsOnPlatform: vi.fn(),
  healthAdd: vi.fn(),
}));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelHealthQueue: { add: healthAdd },
}));
vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      channels: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
      platformConnections: { findFirst: vi.fn().mockResolvedValue(null) },
    },
  }),
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));
vi.mock('../repositories/platform-connections.js', async (orig) => ({
  ...(await orig<typeof import('../repositories/platform-connections.js')>()),
  listSlackConnectionsForTeamAcrossOrgs: teamConnections,
  setConnectionsRevokedAcrossOrgs: setRevoked,
}));
vi.mock('../repositories/channels.js', async (orig) => ({
  ...(await orig<typeof import('../repositories/channels.js')>()),
  listChannelIdsForConnectionsAcrossOrgs: channelsOfConnections,
  listChannelsOnPlatformAcrossOrgs: channelsOnPlatform,
}));

import { app } from '../app.js';

const SECRET = 'lifecycle-secret';

async function post(body: unknown, opts: { secret?: string; ageSeconds?: number } = {}): Promise<Response> {
  const raw = JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000) - (opts.ageSeconds ?? 0));
  const sig =
    'v0=' +
    createHmac('sha256', opts.secret ?? SECRET)
      .update(`v0:${ts}:${raw}`)
      .digest('hex');
  const res = await app.fetch(
    new Request('http://localhost/api/connectors/slack/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-slack-request-timestamp': ts, 'x-slack-signature': sig },
      body: raw,
    }),
  );
  // The event is handled after the reply, so let it finish before the test looks.
  await new Promise((resolve) => setTimeout(resolve, 10));
  return res;
}

const queuedChannels = () => healthAdd.mock.calls.map((call) => (call[1] as { channelId: string }).channelId).sort();

beforeEach(() => {
  vi.stubEnv('SLACK_SIGNING_SECRET', SECRET);
  teamConnections.mockResolvedValue([
    { id: 'conn-1', meta: { teamId: 'T1', botUserId: 'UBOT1' } },
    { id: 'conn-2', meta: { teamId: 'T1', botUserId: 'UBOT2' } },
  ]);
  setRevoked.mockResolvedValue(undefined);
  channelsOfConnections.mockResolvedValue([{ id: 'ch-1' }, { id: 'ch-2' }]);
  channelsOnPlatform.mockResolvedValue([
    { id: 'ch-9', platformConnectionId: 'conn-1' },
    { id: 'ch-other', platformConnectionId: 'conn-elsewhere' },
  ]);
  healthAdd.mockResolvedValue({});
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('Slack events that change what we can send to', () => {
  it('app_uninstalled marks every connection of the workspace revoked and checks all their channels', async () => {
    const res = await post({ type: 'event_callback', team_id: 'T1', event: { type: 'app_uninstalled' } });
    expect(res.status).toBe(200);
    expect(teamConnections).toHaveBeenCalledWith(expect.anything(), 'T1');
    expect(setRevoked).toHaveBeenCalledWith(expect.anything(), ['conn-1', 'conn-2']);
    expect(queuedChannels()).toEqual(['ch-1', 'ch-2']);
  });

  it('tokens_revoked marks only the connection whose bot token was revoked', async () => {
    await post({
      type: 'event_callback',
      team_id: 'T1',
      event: { type: 'tokens_revoked', tokens: { oauth: [], bot: ['UBOT2'] } },
    });
    expect(setRevoked).toHaveBeenCalledWith(expect.anything(), ['conn-2']);
  });

  it('tokens_revoked for a bot we do not know changes nothing', async () => {
    await post({
      type: 'event_callback',
      team_id: 'T1',
      event: { type: 'tokens_revoked', tokens: { bot: ['USOMEONE'] } },
    });
    expect(setRevoked).not.toHaveBeenCalled();
    expect(healthAdd).not.toHaveBeenCalled();
  });

  it.each(['channel_archive', 'group_archive', 'channel_deleted', 'group_deleted'])(
    '%s checks the channel at once, and revokes nothing',
    async (type) => {
      await post({ type: 'event_callback', team_id: 'T1', event: { type, channel: 'C777' } });
      expect(channelsOnPlatform).toHaveBeenCalledWith(expect.anything(), 'slack', 'C777');
      expect(queuedChannels()).toEqual(['ch-9']);
      expect(setRevoked).not.toHaveBeenCalled();
    },
  );

  it('queues each check with its own job id, so an earlier finished check does not hide it', async () => {
    await post({ type: 'event_callback', team_id: 'T1', event: { type: 'channel_archive', channel: 'C777' } });
    const options = healthAdd.mock.calls[0]![2] as { jobId: string };
    expect(options.jobId).toMatch(/^health-event-ch-9-/);
  });

  it('ignores an event type that only exists on every object', async () => {
    const res = await post({ type: 'event_callback', team_id: 'T1', event: { type: 'constructor' } });
    expect(res.status).toBe(200);
    expect(setRevoked).not.toHaveBeenCalled();
  });

  it('refuses a request with a wrong signature, and does nothing', async () => {
    const res = await post(
      { type: 'event_callback', team_id: 'T1', event: { type: 'app_uninstalled' } },
      { secret: 'wrong' },
    );
    expect(res.status).toBe(403);
    expect(setRevoked).not.toHaveBeenCalled();
    expect(healthAdd).not.toHaveBeenCalled();
  });

  it('refuses a request that is too old, and does nothing', async () => {
    const res = await post(
      { type: 'event_callback', team_id: 'T1', event: { type: 'app_uninstalled' } },
      { ageSeconds: 600 },
    );
    expect(res.status).toBe(400);
    expect(setRevoked).not.toHaveBeenCalled();
  });

  it('ignores an event with no workspace or channel to act on, and answers ok', async () => {
    const res = await post({ type: 'event_callback', event: { type: 'app_uninstalled' } });
    expect(res.status).toBe(200);
    const res2 = await post({ type: 'event_callback', team_id: 'T1', event: { type: 'channel_archive' } });
    expect(res2.status).toBe(200);
    expect(setRevoked).not.toHaveBeenCalled();
    expect(healthAdd).not.toHaveBeenCalled();
  });

  it('answers ok even when a check cannot be queued, so Slack does not resend the event', async () => {
    healthAdd.mockRejectedValue(new Error('redis down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await post({ type: 'event_callback', team_id: 'T1', event: { type: 'app_uninstalled' } });
    expect(res.status).toBe(200);
  });
});
