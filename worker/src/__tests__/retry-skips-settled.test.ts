/** An automatic retry that was queued before a manual one must not send the message a second time. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { findDelivery, findHealth, dispatch } = vi.hoisted(() => ({
  findDelivery: vi.fn(),
  findHealth: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: { deliveryLog: { findFirst: findDelivery }, channelHealth: { findFirst: findHealth } },
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
  })),
  deliveryLog: {},
  channelHealth: {},
  channels: {},
  getSystemSetting: vi.fn().mockResolvedValue(null),
}));
vi.mock('../queues/index.js', () => ({ retryQueue: { add: vi.fn() } }));
vi.mock('../processors/channel-dispatch.js', () => ({ processChannelDispatch: dispatch }));

import { processRetry } from '../processors/retry.js';

const job = { announcementId: 'a', channelId: 'c', env: 'live', attemptNumber: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  findHealth.mockResolvedValue(null);
});

describe('processRetry', () => {
  it.each(['sent', 'pending', 'skipped', 'permanently_failed'])(
    'does not send when the delivery is %s',
    async (status) => {
      findDelivery.mockResolvedValue({ status });
      await processRetry(job);
      expect(dispatch).not.toHaveBeenCalled();
    },
  );

  it('sends when the delivery is still failed', async () => {
    findDelivery.mockResolvedValue({ status: 'failed' });
    await processRetry(job);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
