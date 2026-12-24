import { describe, it, expect, vi, beforeEach } from 'vitest';

const slackRemove = vi.fn();
const telegramRemove = vi.fn();

vi.mock('../lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/api')>();
  return {
    ...original,
    connectors: {
      ...original.connectors,
      slack: { ...original.connectors.slack, removeChannel: (...a: unknown[]) => slackRemove(...a) },
      telegram: { ...original.connectors.telegram, removeChannel: (...a: unknown[]) => telegramRemove(...a) },
    },
  };
});

import { canRemoveChannel, removeChannelOf } from '../lib/remove-channel';

const group = { id: 'g1', platform: 'telegram' };

beforeEach(() => {
  slackRemove.mockReset();
  telegramRemove.mockReset();
});

describe('removing a Telegram group', () => {
  it('says the bot left', async () => {
    telegramRemove.mockResolvedValue({ removed: true, botLeft: true, groupShared: false });
    expect(await removeChannelOf(group)).toBe('Removed. ChannelOps left the group.');
    expect(telegramRemove).toHaveBeenCalledWith('g1');
  });

  it('tells the owner to remove the bot in Telegram when it could not leave', async () => {
    telegramRemove.mockResolvedValue({ removed: true, botLeft: false, groupShared: false });
    expect(await removeChannelOf(group)).toMatch(/Telegram would not let ChannelOps leave/);
  });

  it('says the bot stays when another organisation also uses the group', async () => {
    telegramRemove.mockResolvedValue({ removed: true, botLeft: false, groupShared: true });
    expect(await removeChannelOf(group)).toMatch(/another organisation still uses this group, so the bot stays/i);
  });
});

describe('removing a Slack channel', () => {
  it('removes it through its own connection', async () => {
    slackRemove.mockResolvedValue({ botLeft: true });
    const message = await removeChannelOf({ id: 'c9', platform: 'slack', platformConnectionId: 'conn-1' });
    expect(slackRemove).toHaveBeenCalledWith('conn-1', 'c9');
    expect(message).toBe('Removed. ChannelOps left the channel.');
  });

  it('can be removed only for Slack and Telegram', () => {
    expect(canRemoveChannel({ platform: 'slack', platformConnectionId: 'c' })).toBe(true);
    expect(canRemoveChannel({ platform: 'slack' })).toBe(false);
    expect(canRemoveChannel({ platform: 'telegram' })).toBe(true);
    expect(canRemoveChannel({ platform: 'discord' })).toBe(false);
  });
});
