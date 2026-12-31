import { describe, it, expect, vi } from 'vitest';
import { discordPollEveryMs, scheduleDiscordPoll } from '../lib/discord-poll-schedule.js';

describe('discordPollEveryMs', () => {
  it('is 30 seconds while the Gateway is off', () => {
    expect(discordPollEveryMs({})).toBe(30_000);
    expect(discordPollEveryMs({ DISCORD_GATEWAY_ENABLED: 'false' })).toBe(30_000);
  });
  it('is 5 minutes when it is on', () => {
    expect(discordPollEveryMs({ DISCORD_GATEWAY_ENABLED: 'true' })).toBe(300_000);
  });
  it('takes a longer interval from DISCORD_POLL_EVERY_MS, but never one under 30 seconds', () => {
    expect(discordPollEveryMs({ DISCORD_GATEWAY_ENABLED: 'true', DISCORD_POLL_EVERY_MS: '600000' })).toBe(600_000);
    expect(discordPollEveryMs({ DISCORD_GATEWAY_ENABLED: 'true', DISCORD_POLL_EVERY_MS: '1000' })).toBe(300_000);
    expect(discordPollEveryMs({ DISCORD_GATEWAY_ENABLED: 'true', DISCORD_POLL_EVERY_MS: 'x' })).toBe(300_000);
  });
});

describe('scheduleDiscordPoll', () => {
  it('removes a schedule with another interval, so two never run together', async () => {
    const queue = {
      getRepeatableJobs: async () => [
        { name: 'poll', key: 'old', every: 30_000 },
        { name: 'other', key: 'keep', every: 1 },
      ],
      removeRepeatableByKey: vi.fn(async () => true),
      add: vi.fn(async () => undefined),
    };
    await scheduleDiscordPoll(queue as never, 300_000);
    expect(queue.removeRepeatableByKey).toHaveBeenCalledTimes(1);
    expect(queue.removeRepeatableByKey).toHaveBeenCalledWith('old');
    expect(queue.add).toHaveBeenCalledWith(
      'poll',
      {},
      { repeat: { every: 300_000 }, jobId: 'discord-poll-repeatable' },
    );
  });
  it('leaves a schedule that already has the interval', async () => {
    const queue = {
      getRepeatableJobs: async () => [{ name: 'poll', key: 'same', every: 30_000 }],
      removeRepeatableByKey: vi.fn(),
      add: vi.fn(async () => undefined),
    };
    await scheduleDiscordPoll(queue as never, 30_000);
    expect(queue.removeRepeatableByKey).not.toHaveBeenCalled();
  });
});
