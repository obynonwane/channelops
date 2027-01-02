import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  returning: vi.fn(),
  set: vi.fn(),
  findMany: vi.fn(),
  complete: vi.fn(),
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    update: vi.fn(() => ({ set: h.set })),
    query: { announcements: { findMany: h.findMany } },
  })),
  announcements: { id: 'id', status: 'status' },
  deliveryLog: { status: 'status', sentAt: 'sentAt', announcementId: 'announcementId' },
}));
vi.mock('drizzle-orm', () => ({
  and: (...a: unknown[]) => a,
  eq: (...a: unknown[]) => a,
  lt: (...a: unknown[]) => a,
  inArray: (...a: unknown[]) => a,
}));
vi.mock('../processors/channel-dispatch.js', () => ({ completeIfDone: h.complete }));

import { expireWaitingWhatsApp } from '../processors/whatsapp-waiting-sweep.js';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({ where: vi.fn(() => ({ returning: h.returning })) });
  h.findMany.mockResolvedValue([]);
});

describe('waiting deliveries with no reply', () => {
  it('fails them with a plain reason once they are a week old', async () => {
    h.returning.mockResolvedValue([{ announcementId: 'a1' }, { announcementId: 'a1' }, { announcementId: 'a2' }]);
    const now = new Date('2027-01-20T00:00:00Z');
    expect(await expireWaitingWhatsApp(now)).toBe(3);
    expect(h.set).toHaveBeenCalledWith({
      status: 'failed',
      error: 'No reply within 7 days, so the full message was not sent.',
    });
    const cutoff = (h.set.mock.results[0]!.value.where.mock.calls[0]![0] as unknown[][])
      .flat(2)
      .find((x) => x instanceof Date);
    expect(cutoff).toEqual(new Date('2027-01-13T00:00:00Z'));
  });

  it('lets an announcement that was only waiting on them finish', async () => {
    h.returning.mockResolvedValue([{ announcementId: 'a1' }]);
    h.findMany.mockResolvedValue([{ id: 'a1', status: 'sending' }]);
    await expireWaitingWhatsApp();
    expect(h.complete).toHaveBeenCalledTimes(1);
    expect(h.complete.mock.calls[0]![1]).toEqual({ announcementId: 'a1', channelId: '', env: 'live' });
  });

  it('does nothing when nothing is old enough', async () => {
    h.returning.mockResolvedValue([]);
    expect(await expireWaitingWhatsApp()).toBe(0);
    expect(h.findMany).not.toHaveBeenCalled();
  });
});
