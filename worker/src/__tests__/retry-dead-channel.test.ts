import { describe, it, expect, vi } from 'vitest';

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  deliveryLog: {},
  channelHealth: {},
  channels: {},
  getSystemSetting: vi.fn(),
}));
vi.mock('../queues/index.js', () => ({ retryQueue: { add: vi.fn() } }));

import { isNonRetryable } from '../processors/retry.js';
import { DeadChannelError } from '../lib/send-errors.js';

describe('isNonRetryable', () => {
  it('does not retry a channel that is gone, whatever its words', () => {
    expect(isNonRetryable(new DeadChannelError('The bot was removed from this Telegram group.'))).toBe(true);
  });

  it('keeps the old rule for 401, 403 and 404 in the text', () => {
    expect(isNonRetryable(new Error('Discord edit error 404'))).toBe(true);
  });

  it('retries an ordinary failure', () => {
    expect(isNonRetryable(new Error('boom'))).toBe(false);
  });
});
