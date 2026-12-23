/** Each round reads the reminder fresh and sends the message in the platform's own formatting. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { slack, telegram, discord, row } = vi.hoisted(() => ({
  slack: vi.fn(),
  telegram: vi.fn(),
  discord: vi.fn(),
  row: {
    value: {} as Record<string, unknown>,
  },
}));

function channelOf(platform: string) {
  return {
    id: `c-${platform}`,
    platform,
    externalId: 'X1',
    platformConnectionId: 'pc1',
    removedAt: null,
    isShared: false,
  };
}

vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      reminderConfigs: { findFirst: async () => row.value },
      reminderTargets: {
        findMany: async () =>
          ['slack', 'telegram', 'discord'].map((p) => ({
            id: `t-${p}`,
            status: 'pending',
            sendCount: 0,
            channel: channelOf(p),
          })),
        findFirst: async () => ({ id: 'still' }),
      },
      platformConnections: { findFirst: async () => ({ id: 'pc1', meta: { token: 'enc:x', botToken: 'enc:x' } }) },
    },
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  }),
  channels: {},
  platformConnections: {},
  reminderConfigs: {},
  reminderTargets: {},
  decryptSecret: (v: string) => v,
}));
vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: async () => false }));
vi.mock('../lib/telegram-token.js', () => ({ connectionToken: () => 'enc:x' }));
vi.mock('../lib/reminder-branding.js', () => ({ reminderBranding: () => async () => undefined }));
vi.mock('../senders/slack.js', () => ({ sendSlackMessage: slack }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: telegram }));
vi.mock('../senders/discord.js', () => ({ sendDiscordMessage: discord }));

import { processReminder } from '../processors/reminder.js';

const base = {
  id: 'r1',
  orgId: 'o1',
  status: 'active',
  deadlineAt: null,
  maxSends: 5,
  title: 'Weekly',
  message: 'Please **confirm**',
  attachmentUrls: [] as string[],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  row.value = { ...base };
});

describe('reminder round', () => {
  it('sends the message in each platform’s own formatting', async () => {
    await processReminder({ reminderId: 'r1' });
    expect(slack.mock.calls[0]?.[2]).toEqual({ title: 'Weekly', text: 'Please *confirm*' });
    expect(telegram.mock.calls[0]?.[2]).toEqual({ title: 'Weekly', text: 'Please <b>confirm</b>' });
    expect(discord.mock.calls[0]?.[2]).toEqual({ title: 'Weekly', text: 'Please **confirm**' });
  });

  it('sends the attachments with the message', async () => {
    row.value = { ...base, attachmentUrls: ['https://example.com/a.pdf'] };
    await processReminder({ reminderId: 'r1' });
    expect(slack.mock.calls[0]?.[2]).toMatchObject({ attachmentUrls: ['https://example.com/a.pdf'] });
  });

  it('uses an edited message on the next round', async () => {
    await processReminder({ reminderId: 'r1' });
    row.value = { ...base, message: 'Now *different*' };
    await processReminder({ reminderId: 'r1' });
    expect(slack.mock.calls[1]?.[2]).toMatchObject({ text: 'Now _different_' });
  });
});
