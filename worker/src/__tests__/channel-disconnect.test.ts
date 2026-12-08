import { describe, it, expect, vi, beforeEach } from 'vitest';

const { emit, notify } = vi.hoisted(() => ({ emit: vi.fn(), notify: vi.fn() }));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: emit }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: notify }));
vi.mock('../db/index.js', () => ({
  channelHealth: { channelId: 'channel_id' },
  deliveryLog: { announcementId: 'a', channelId: 'c' },
  platformConnections: { id: 'id' },
}));

import { markChannelDisconnected, recordFailedSend } from '../lib/channel-disconnect.js';
import { DeadChannelError } from '../lib/send-errors.js';

const channel = { id: 'ch-1', orgId: 'org-1', name: 'Ops', platform: 'telegram', platformConnectionId: 'pc-1' };

function fakeDb(previousStatus: string | undefined) {
  const onConflictDoUpdate = vi.fn().mockResolvedValue([]);
  const values = vi.fn(() => ({ onConflictDoUpdate }));
  return {
    db: {
      query: {
        channelHealth: {
          findFirst: vi.fn().mockResolvedValue(previousStatus ? { status: previousStatus } : undefined),
        },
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
