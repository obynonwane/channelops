import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  channels: {},
  channelHealth: {},
  channelSpaceAssignments: {},
  platformConnections: {},
  decryptSecret: vi.fn((s: string) => s),
}));

vi.mock('../lib/emit-webhook.js', () => ({
  emitWebhookEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../lib/notify-org.js', () => ({
  notifyOrgAdmins: vi.fn().mockResolvedValue(undefined),
}));

import { processChannelHealth, scheduleChannelHealthChecks } from '../processors/channel-health.js';
import { createDb } from '../db/index.js';
import { emitWebhookEvent } from '../lib/emit-webhook.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';

function makeInsertUpsertChain() {
  const chain = {
    values: vi.fn(),
    onConflictDoUpdate: vi.fn().mockResolvedValue([]),
  };
  chain.values.mockReturnValue(chain);
  return chain;
}

function makeUpdateChain() {
  const chain = {
    set: vi.fn(),
    where: vi.fn().mockResolvedValue([]),
  };
  chain.set.mockReturnValue(chain);
  return chain;
}

const makeChannel = (platform = 'slack', overrides: Record<string, unknown> = {}) => ({
  id: 'ch-1',
  orgId: 'org-1',
  platform,
  name: 'test-channel',
  env: 'live',
  platformConnectionId: 'conn-1',
  ...overrides,
});

const makeConn = (metaOverrides: Record<string, unknown> = {}) => ({
  id: 'conn-1',
  platform: 'slack',
  meta: { token: 'xoxb-test', ...metaOverrides },
});

const mockDb = {
  insert: vi.fn(),
  update: vi.fn(),
  query: {
    channels: { findFirst: vi.fn(), findMany: vi.fn() },
    platformConnections: { findFirst: vi.fn() },
    channelHealth: { findFirst: vi.fn() },
    channelSpaceAssignments: { findMany: vi.fn() },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createDb).mockReturnValue(mockDb as unknown as ReturnType<typeof createDb>);
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/test');
  vi.stubEnv('APP_URL', 'https://app.channelops.io');
  mockDb.insert.mockReturnValue(makeInsertUpsertChain());
  mockDb.update.mockReturnValue(makeUpdateChain());
  mockDb.query.channelSpaceAssignments.findMany.mockResolvedValue([{ spaceId: 'space-1' }]);
});

describe('processChannelHealth', () => {
  it('returns early when channel not found', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(null);
    await expect(processChannelHealth({ channelId: 'ch-999' })).resolves.toBeUndefined();
    expect(mockDb.query.platformConnections.findFirst).not.toHaveBeenCalled();
  });

  it('returns early when platform connection not found', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel());
    mockDb.query.platformConnections.findFirst.mockResolvedValue(null);
    await expect(processChannelHealth({ channelId: 'ch-1' })).resolves.toBeUndefined();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('marks Slack channel connected when auth.test returns ok', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('slack'));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn());
    mockDb.query.channelHealth.findFirst.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true }),
      text: async () => '',
    });

    await processChannelHealth({ channelId: 'ch-1' });

    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    const insertArgs = mockDb.insert.mock.results[0]?.value as { values: ReturnType<typeof vi.fn> };
    const vals = insertArgs.values.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(vals.status).toBe('connected');
    expect(emitWebhookEvent).not.toHaveBeenCalled();
  });

  it('marks Slack channel disconnected on auth failure and fires webhook', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('slack'));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn());
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'connected' });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, error: 'invalid_auth' }),
      text: async () => '',
    });

    await processChannelHealth({ channelId: 'ch-1' });

    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    const insertArgs = mockDb.insert.mock.results[0]?.value as { values: ReturnType<typeof vi.fn> };
    const vals = insertArgs.values.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(vals.status).toBe('disconnected');
    expect(emitWebhookEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'channel.disconnected' }));
    expect(notifyOrgAdmins).toHaveBeenCalledTimes(1);
  });

  it('does NOT fire webhook when channel was already disconnected', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('slack'));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn());
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'disconnected' });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false }),
      text: async () => '',
    });

    await processChannelHealth({ channelId: 'ch-1' });

    expect(emitWebhookEvent).not.toHaveBeenCalled();
  });

  it('marks Telegram channel healthy when getMe returns ok', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('telegram'));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn({ token: 'bot123' }));
    mockDb.query.channelHealth.findFirst.mockResolvedValue(null);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true }),
      text: async () => '',
    });

    await processChannelHealth({ channelId: 'ch-1' });

    const insertArgs = mockDb.insert.mock.results[0]?.value as { values: ReturnType<typeof vi.fn> };
    const vals = insertArgs.values.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(vals.status).toBe('connected');
  });

  it('marks non-Slack/Telegram channel healthy when token exists', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('whatsapp'));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn({ token: 'wa-token' }));
    mockDb.query.channelHealth.findFirst.mockResolvedValue(null);

    await processChannelHealth({ channelId: 'ch-1' });

    expect(mockFetch).not.toHaveBeenCalled();
    const insertArgs = mockDb.insert.mock.results[0]?.value as { values: ReturnType<typeof vi.fn> };
    const vals = insertArgs.values.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(vals.status).toBe('connected');
  });

  it('marks channel disconnected when fetch throws', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('slack'));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn());
    mockDb.query.channelHealth.findFirst.mockResolvedValue(null);
    mockFetch.mockRejectedValueOnce(new Error('network timeout'));

    await expect(processChannelHealth({ channelId: 'ch-1' })).resolves.toBeUndefined();
    const insertArgs = mockDb.insert.mock.results[0]?.value as { values: ReturnType<typeof vi.fn> };
    const vals = insertArgs.values.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(vals.status).toBe('disconnected');
  });
});

describe('processChannelHealth: the channel itself', () => {
  const answer = (body: Record<string, unknown>) => ({ ok: true, status: 200, json: async () => body });
  const insertedStatus = () => {
    const chain = mockDb.insert.mock.results[0]?.value as { values: ReturnType<typeof vi.fn> };
    return (chain.values.mock.calls[0]?.[0] as Record<string, unknown>).status;
  };

  beforeEach(() => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('slack', { externalId: 'C1' }));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn());
  });

  it('marks a Slack channel disconnected when it is archived, although the token is fine', async () => {
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'connected' });
    mockFetch
      .mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValueOnce(answer({ ok: true, channel: { is_archived: true } }));
    await processChannelHealth({ channelId: 'ch-1' });
    expect(insertedStatus()).toBe('disconnected');
    expect(emitWebhookEvent).toHaveBeenCalledOnce();
  });

  it('sends no second notice when an archived channel was already disconnected', async () => {
    mockDb.query.platformConnections.findFirst.mockResolvedValue(
      makeConn({ grantedScopes: ['channels:read', 'groups:read'] }),
    );
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'disconnected' });
    mockFetch
      .mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValueOnce(answer({ ok: false, error: 'channel_not_found' }));
    await processChannelHealth({ channelId: 'ch-1' });
    expect(insertedStatus()).toBe('disconnected');
    expect(emitWebhookEvent).not.toHaveBeenCalled();
    expect(notifyOrgAdmins).not.toHaveBeenCalled();
  });

  it('sets a disconnected channel back to connected once the channel check passes', async () => {
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'disconnected' });
    mockFetch
      .mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValueOnce(answer({ ok: true, channel: { is_archived: false } }));
    await processChannelHealth({ channelId: 'ch-1' });
    expect(insertedStatus()).toBe('connected');
  });

  it('leaves a disconnected channel alone when the channel check is inconclusive', async () => {
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'disconnected' });
    mockFetch
      .mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValueOnce(answer({ ok: false, error: 'ratelimited' }));
    await processChannelHealth({ channelId: 'ch-1' });
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it('falls back to the token check when the app cannot check channels, so a short outage heals', async () => {
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'disconnected' });
    mockFetch
      .mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValueOnce(answer({ ok: false, error: 'missing_scope' }));
    await processChannelHealth({ channelId: 'ch-1' });
    expect(insertedStatus()).toBe('connected');
  });

  it('marks a Telegram channel disconnected when the bot was removed from the group', async () => {
    mockDb.query.channels.findFirst.mockResolvedValue(makeChannel('telegram', { externalId: '-100' }));
    mockDb.query.platformConnections.findFirst.mockResolvedValue(makeConn({ token: 'bot123' }));
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'connected' });
    mockFetch
      .mockResolvedValueOnce(answer({ ok: true }))
      .mockResolvedValueOnce(
        answer({ ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the group chat' }),
      );
    await processChannelHealth({ channelId: 'ch-1' });
    expect(insertedStatus()).toBe('disconnected');
  });
});

describe('scheduleChannelHealthChecks', () => {
  it('enqueues a job for each live channel', async () => {
    mockDb.query.channels.findMany.mockResolvedValue([{ id: 'ch-1' }, { id: 'ch-2' }]);
    const mockQueue = { add: vi.fn().mockResolvedValue({}) };

    await scheduleChannelHealthChecks(mockQueue as unknown as import('bullmq').Queue<{ channelId: string }>);

    expect(mockQueue.add).toHaveBeenCalledTimes(2);
    expect(mockQueue.add).toHaveBeenCalledWith(
      'check',
      { channelId: 'ch-1' },
      expect.objectContaining({ removeOnComplete: true }),
    );
    expect(mockQueue.add).toHaveBeenCalledWith(
      'check',
      { channelId: 'ch-2' },
      expect.objectContaining({ removeOnComplete: true }),
    );
  });

  it('enqueues nothing when no live channels exist', async () => {
    mockDb.query.channels.findMany.mockResolvedValue([]);
    const mockQueue = { add: vi.fn() };

    await scheduleChannelHealthChecks(mockQueue as unknown as import('bullmq').Queue<{ channelId: string }>);
    expect(mockQueue.add).not.toHaveBeenCalled();
  });
});
