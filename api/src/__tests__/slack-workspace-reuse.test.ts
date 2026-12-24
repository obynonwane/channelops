import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { join, list, create, findByTeam, refresh, upsert } = vi.hoisted(() => ({
  join: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  findByTeam: vi.fn(),
  refresh: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['conversations'] = { list, join };
  }),
}));
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));
vi.mock('../db/index.js', () => ({}));
vi.mock('../services/channel-home.js', () => ({ placeConnectionChannelsInHomeSpace: vi.fn() }));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: create,
  findSlackConnectionByTeam: findByTeam,
  refreshPlatformConnection: refresh,
  updatePlatformConnectionMeta: vi.fn(),
}));
vi.mock('../repositories/channels.js', () => ({
  ChannelChoiceError: class ChannelChoiceError extends Error {},
  upsertChannel: upsert,
}));

import { exchangeSlackCode, syncSlackChannels } from '../services/slack-connector.js';
import type { Db } from '../db/index.js';

const db = {} as Db;

function slackReplies(team: { id: string; name: string }) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      json: async () => ({
        ok: true,
        access_token: 'xoxb-new',
        team,
        bot_user_id: 'U1',
        scope: 'chat:write,channels:read',
      }),
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue({ id: 'conn-new' });
  upsert.mockResolvedValue({ id: 'chan-1' });
  refresh.mockResolvedValue({ id: 'conn-old' });
});
afterEach(() => vi.unstubAllGlobals());

describe('connecting a Slack workspace twice', () => {
  it('reuses the organisation connection for the same workspace and says so', async () => {
    findByTeam.mockResolvedValue({ id: 'conn-old', meta: { teamId: 'T1', homeSpaceId: 'sp-1' } });
    slackReplies({ id: 'T1', name: 'NubiaPay' });
    const out = await exchangeSlackCode(db, 'code', 'org-1');
    expect(out).toEqual({ connectionId: 'conn-old', already: true });
    expect(create).not.toHaveBeenCalled();
    expect(findByTeam).toHaveBeenCalledWith(db, 'org-1', 'T1');
    const patch = refresh.mock.calls[0]?.[3] as { meta: Record<string, unknown>; name: string; status: string };
    expect(patch.status).toBe('active');
    expect(patch.name).toBe('NubiaPay');
    expect(patch.meta['token']).toBe('enc:xoxb-new');
    expect(patch.meta['homeSpaceId']).toBe('sp-1');
  });

  it('creates a connection for a workspace the organisation does not have yet', async () => {
    findByTeam.mockResolvedValue(undefined);
    slackReplies({ id: 'T2', name: 'Other' });
    const out = await exchangeSlackCode(db, 'code', 'org-1');
    expect(out).toEqual({ connectionId: 'conn-new', already: false });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('importing channels from Slack', () => {
  beforeEach(() => {
    list.mockResolvedValue({
      channels: [
        { id: 'C1', name: 'general', is_private: false },
        { id: 'C2', name: 'random', is_private: false },
      ],
    });
  });

  it('joins only the channels that were chosen', async () => {
    const out = await syncSlackChannels(db, 'conn-1', 'org-1', 'enc:t', { channelIds: ['C1'] });
    expect(out).toEqual({ imported: 1, skipped: 1, refused: [] });
    expect(join).toHaveBeenCalledTimes(1);
    expect(join).toHaveBeenCalledWith({ channel: 'C1' });
  });

  it('treats a channel whose sharing invite is still pending as shared', async () => {
    list.mockResolvedValue({
      channels: [{ id: 'C3', name: 'partners', is_private: true, is_pending_ext_shared: true }],
    });
    await syncSlackChannels(db, 'conn-1', 'org-1', 'enc:t', { channelIds: ['C3'] });
    expect(upsert).toHaveBeenCalledWith(db, expect.objectContaining({ isShared: true }), expect.anything());
  });

  it('can refresh channels without joining any', async () => {
    await syncSlackChannels(db, 'conn-1', 'org-1', 'enc:t', { channelIds: ['C1', 'C2'], join: false });
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(join).not.toHaveBeenCalled();
  });
});
