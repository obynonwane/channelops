import { describe, it, expect, vi, afterEach } from 'vitest';

const findMany = vi.fn();
vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({ query: { channels: { findMany } } })),
  channels: {},
  channelHealth: {},
  channelSpaceAssignments: {},
  platformConnections: {},
  decryptSecret: vi.fn((s: string) => s),
}));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: vi.fn() }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: vi.fn() }));

import { scheduleChannelHealthChecks } from '../processors/channel-health.js';

type Queue = import('bullmq').Queue<{ channelId: string }>;

/** Like BullMQ: an add whose job id was already used is dropped, because finished jobs are kept unless removed. */
function dedupingQueue() {
  const seen = new Set<string>();
  const accepted: string[] = [];
  const add = vi.fn(async (_name: string, data: { channelId: string }, opts?: { jobId?: string }) => {
    const id = opts?.jobId ?? `auto-${accepted.length}`;
    if (seen.has(id)) return;
    seen.add(id);
    accepted.push(data.channelId);
  });
  return { queue: { add } as unknown as Queue, accepted };
}

describe('scheduleChannelHealthChecks over several hours', () => {
  afterEach(() => vi.useRealTimers());

  it('checks a channel again every hour', async () => {
    vi.useFakeTimers();
    findMany.mockResolvedValue([{ id: 'ch-1' }]);
    process.env['DATABASE_URL'] = 'postgres://localhost/x';
    const { queue, accepted } = dedupingQueue();

    vi.setSystemTime(new Date('2027-01-01T10:00:00Z'));
    await scheduleChannelHealthChecks(queue);
    vi.setSystemTime(new Date('2027-01-01T11:00:00Z'));
    await scheduleChannelHealthChecks(queue);

    expect(accepted).toEqual(['ch-1', 'ch-1']);
  });

  it('does not queue the same channel twice within one hour', async () => {
    vi.useFakeTimers();
    findMany.mockResolvedValue([{ id: 'ch-1' }]);
    const { queue, accepted } = dedupingQueue();

    vi.setSystemTime(new Date('2027-01-01T10:00:00Z'));
    await scheduleChannelHealthChecks(queue);
    vi.setSystemTime(new Date('2027-01-01T10:30:00Z'));
    await scheduleChannelHealthChecks(queue);

    expect(accepted).toEqual(['ch-1']);
  });

  it('removes finished jobs so they do not pile up', async () => {
    findMany.mockResolvedValue([{ id: 'ch-1' }]);
    const add = vi.fn().mockResolvedValue({});
    await scheduleChannelHealthChecks({ add } as unknown as Queue);
    expect(add.mock.calls[0]?.[2]).toMatchObject({ removeOnComplete: true, removeOnFail: true });
  });
});
