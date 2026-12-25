import { describe, it, expect, vi, beforeEach } from 'vitest';

const { emit, notify } = vi.hoisted(() => ({ emit: vi.fn(), notify: vi.fn() }));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: emit }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: notify }));
vi.mock('../db/index.js', () => ({
  channelHealth: { channelId: 'channel_id' },
  deliveryLog: { announcementId: 'a', channelId: 'c' },
  platformConnections: { id: 'id' },
  channels: { platformConnectionId: 'pc', orgId: 'o', id: 'id' },
  channelSpaceAssignments: { channelId: 'channel_id' },
}));

import { markChannelDisconnected, recordFailedSend } from '../lib/channel-disconnect.js';
import { DeadChannelError } from '../lib/send-errors.js';

const channel = { id: 'ch-1', orgId: 'org-1', name: 'Ops', platform: 'telegram', platformConnectionId: 'pc-1' };

function fakeDb(
  previousStatus: string | undefined,
  siblings: Array<{ id: string; env?: string }> = [],
  alreadyDown: string[] = [],
  channelSpaces: string[] = ['space-1'],
) {
  const onConflictDoUpdate = vi.fn().mockResolvedValue([]);
  const values = vi.fn((_rows: unknown) => ({ onConflictDoUpdate }));
  return {
    db: {
      query: {
        channelHealth: {
          findFirst: vi.fn().mockResolvedValue(previousStatus ? { status: previousStatus } : undefined),
          findMany: vi.fn().mockResolvedValue(alreadyDown.map((channelId) => ({ channelId }))),
        },
        channels: { findMany: vi.fn().mockResolvedValue(siblings) },
        channelSpaceAssignments: { findMany: vi.fn().mockResolvedValue(channelSpaces.map((spaceId) => ({ spaceId }))) },
        platformConnections: { findFirst: vi.fn().mockResolvedValue({ meta: {} }) },
      },
      insert: vi.fn(() => ({ values })),
      update: vi.fn(() => ({ set: vi.fn((_values: unknown) => ({ where: vi.fn().mockResolvedValue([]) })) })),
    },
    values,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  emit.mockResolvedValue(undefined);
  notify.mockResolvedValue(undefined);
});

describe('markChannelDisconnected', () => {
  it('records the channel as disconnected and tells the org the first time', async () => {
    const { db, values } = fakeDb('connected');
    await markChannelDisconnected(db as never, channel);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'ch-1', status: 'disconnected' }));
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ event: 'channel.disconnected', orgId: 'org-1' }));
    expect(notify).toHaveBeenCalledOnce();
  });

  it('tells each Space the channel belongs to, once, and no other', async () => {
    const { db } = fakeDb('connected', [], [], ['space-1', 'space-2']);
    await markChannelDisconnected(db as never, channel);
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit.mock.calls.map((c) => (c[0] as { spaceId: string }).spaceId).sort()).toEqual(['space-1', 'space-2']);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('tells the org when there was no record before', async () => {
    const { db } = fakeDb(undefined);
    await markChannelDisconnected(db as never, channel);
    expect(emit).toHaveBeenCalledOnce();
  });

  it('sends no second event or notification when it was already disconnected', async () => {
    const { db, values } = fakeDb('disconnected');
    await markChannelDisconnected(db as never, channel);
    expect(values).toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('recordFailedSend', () => {
  it('does not let a failure while marking the channel hide the send failure', async () => {
    const { db } = fakeDb('connected');
    db.insert.mockImplementation(() => {
      throw new Error('database down');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(recordFailedSend(db as never, channel, 'ann-1', new DeadChannelError('gone'))).resolves.toBe(true);
  });

  it('reports an ordinary failure as not gone, and marks nothing', async () => {
    const { db, values } = fakeDb('connected');
    await expect(recordFailedSend(db as never, channel, 'ann-1', new Error('boom'))).resolves.toBe(false);
    expect(values).not.toHaveBeenCalled();
  });
});

describe('recordFailedSend: a connection that no longer works', () => {
  const withConnection = { ...channel, platformConnectionId: 'pc-1' };

  it('also marks the connection revoked when the token is the problem', async () => {
    const { db } = fakeDb('connected');
    const sets: unknown[] = [];
    db.update = vi.fn(() => ({
      set: vi.fn((v: unknown) => {
        sets.push(v);
        return { where: vi.fn().mockResolvedValue([]) };
      }),
    }));
    await recordFailedSend(db as never, withConnection, 'ann-1', new DeadChannelError('revoked', 'connection'));
    expect(sets).toContainEqual({ status: 'revoked' });
  });

  it('leaves the connection alone when only the channel is gone', async () => {
    const { db } = fakeDb('connected');
    const sets: unknown[] = [];
    db.update = vi.fn(() => ({
      set: vi.fn((v: unknown) => {
        sets.push(v);
        return { where: vi.fn().mockResolvedValue([]) };
      }),
    }));
    await recordFailedSend(db as never, withConnection, 'ann-1', new DeadChannelError('archived', 'channel'));
    expect(sets).not.toContainEqual({ status: 'revoked' });
  });
});

describe('recordFailedSend: the other channels on a revoked connection', () => {
  const dead = new DeadChannelError('revoked', 'connection');

  it('marks them disconnected too, without a notice for each', async () => {
    const { db, values } = fakeDb('connected', [
      { id: 'ch-1', env: 'live' },
      { id: 'ch-2', env: 'live' },
      { id: 'ch-3', env: 'live' },
    ]);
    await recordFailedSend(db as never, channel, 'ann-1', dead);
    const rows = values.mock.calls.flatMap((c) => (Array.isArray(c[0]) ? c[0] : [])) as Array<{
      channelId: string;
      status: string;
    }>;
    expect(rows.map((r) => r.channelId).sort()).toEqual(['ch-2', 'ch-3']);
    expect(rows.every((r) => r.status === 'disconnected')).toBe(true);
    expect(notify).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledOnce();
  });

  it('skips test channels, which no health check ever brings back, and ones already down', async () => {
    const { db, values } = fakeDb(
      'connected',
      [
        { id: 'ch-1', env: 'live' },
        { id: 'ch-2', env: 'test' },
        { id: 'ch-3', env: 'live' },
        { id: 'ch-4', env: 'live' },
      ],
      ['ch-3'],
    );
    await recordFailedSend(db as never, channel, 'ann-1', dead);
    const rows = values.mock.calls.flatMap((c) => (Array.isArray(c[0]) ? c[0] : [])) as Array<{ channelId: string }>;
    expect(rows.map((r) => r.channelId)).toEqual(['ch-4']);
  });

  it('leaves them alone when only this channel is gone', async () => {
    const { db, values } = fakeDb('connected', [
      { id: 'ch-1', env: 'live' },
      { id: 'ch-2', env: 'live' },
    ]);
    await recordFailedSend(db as never, channel, 'ann-1', new DeadChannelError('archived', 'channel'));
    const arrays = values.mock.calls.filter((c) => Array.isArray(c[0]));
    expect(arrays).toHaveLength(0);
  });

  it('still reports the failure when marking the others goes wrong', async () => {
    const { db } = fakeDb('connected');
    db.query.channels.findMany.mockRejectedValue(new Error('database down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(recordFailedSend(db as never, channel, 'ann-1', dead)).resolves.toBe(true);
  });
});
