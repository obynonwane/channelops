import { describe, it, expect, vi, beforeEach } from 'vitest';

const { emit, notify } = vi.hoisted(() => ({ emit: vi.fn(), notify: vi.fn() }));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: emit }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: notify }));
vi.mock('../db/index.js', () => ({ channelHealth: { channelId: 'channel_id' } }));

import { markChannelDisconnected } from '../lib/channel-disconnect.js';

const channel = { id: 'ch-1', orgId: 'org-1', name: 'Ops', platform: 'telegram' };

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
    } as never,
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
    await markChannelDisconnected(db, channel);
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'ch-1', status: 'disconnected' }));
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ event: 'channel.disconnected', orgId: 'org-1' }));
    expect(notify).toHaveBeenCalledOnce();
  });

  it('tells the org when there was no record before', async () => {
    const { db } = fakeDb(undefined);
    await markChannelDisconnected(db, channel);
    expect(emit).toHaveBeenCalledOnce();
  });

  it('sends no second event or notification when it was already disconnected', async () => {
    const { db, values } = fakeDb('disconnected');
    await markChannelDisconnected(db, channel);
    expect(values).toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});
