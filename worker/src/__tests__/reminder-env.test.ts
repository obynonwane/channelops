/** A live reminder never posts to a channel that has since become a test channel, and the other way round. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { send, state } = vi.hoisted(() => ({ send: vi.fn(), state: { reminderEnv: 'live', channelEnv: 'test' } }));

vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      reminderConfigs: {
        findFirst: async () => ({
          id: 'r1',
          orgId: 'o1',
          status: 'active',
          deadlineAt: null,
          maxSends: 5,
          title: 'Confirm',
          message: 'Please confirm',
          env: state.reminderEnv,
          viaConnections: {},
          attachmentUrls: [],
        }),
      },
      reminderTargets: {
        findMany: async () => [
          {
            id: 't1',
            status: 'pending',
            sendCount: 0,
            channel: {
              id: 'c1',
              platform: 'slack',
              externalId: 'C1',
              platformConnectionId: 'pc1',
              removedAt: null,
              env: state.channelEnv,
            },
          },
        ],
        findFirst: async () => ({ id: 't1' }),
      },
      platformConnections: { findFirst: async () => ({ id: 'pc1', orgId: 'o1', meta: { token: 'enc:x' } }) },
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
vi.mock('../lib/reminder-branding.js', () => ({ reminderBranding: () => async () => ({}) }));
vi.mock('../lib/via-connection.js', () => ({
  connectionIdFor: () => 'pc1',
  lookOrOrg: async () => ({}),
  ownsChannelsOf: () => true,
  skipsChosenBot: async () => false,
}));
vi.mock('../senders/slack.js', () => ({ sendSlackMessage: send }));
vi.mock('../lib/telegram-token.js', () => ({ connectionToken: () => 'enc:x' }));

import { processReminder } from '../processors/reminder.js';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
});

describe('reminder and the test or live setting', () => {
  it('does not send a live reminder to a test channel', async () => {
    state.reminderEnv = 'live';
    state.channelEnv = 'test';
    await processReminder({ reminderId: 'r1' });
    expect(send).not.toHaveBeenCalled();
  });

  it('sends a live reminder to a live channel', async () => {
    state.reminderEnv = 'live';
    state.channelEnv = 'live';
    await processReminder({ reminderId: 'r1' });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
