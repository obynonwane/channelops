/** A reminder carries the organisation's name and logo, as an announcement does. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { slack, telegram, state } = vi.hoisted(() => ({
  slack: vi.fn(),
  telegram: vi.fn(),
  state: {
    org: null as unknown,
    platform: 'slack',
    meta: { token: 'enc:x' } as Record<string, unknown>,
    orgReads: 0,
    shared: false,
    orgFails: false,
  },
}));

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
          attachmentUrls: [],
          title: 'Check in',
          message: 'Please confirm',
        }),
      },
      reminderTargets: {
        findMany: async () =>
          ['c1', 'c2'].map((id) => ({
            id: `t-${id}`,
            status: 'pending',
            sendCount: 0,
            channel: {
              id,
              platform: state.platform,
              externalId: id,
              platformConnectionId: 'pc1',
              removedAt: null,
              isShared: state.shared,
            },
          })),
        findFirst: async () => null,
      },
      platformConnections: { findFirst: async () => ({ id: 'pc1', meta: state.meta }) },
      orgs: {
        findFirst: async () => {
          state.orgReads += 1;
          if (state.orgFails) throw new Error('db down');
          return state.org;
        },
      },
    },
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  }),
  channels: {},
  platformConnections: {},
  reminderConfigs: {},
  reminderTargets: {},
  orgs: {},
  decryptSecret: (v: string) => v,
}));
vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: async () => false }));
vi.mock('../senders/slack.js', () => ({ sendSlackMessage: slack }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: telegram }));

import { processReminder } from '../processors/reminder.js';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  state.platform = 'slack';
  state.meta = { token: 'enc:x' };
  state.orgReads = 0;
  state.shared = false;
  state.orgFails = false;
  state.org = { name: 'Acme Ltd', displayName: 'Acme Partners', logoUrl: 'https://cdn.example.com/logo.png' };
});

describe('reminder branding', () => {
  it('Slack gets the display name and logo, and the organisation is read once for all channels', async () => {
    await processReminder({ reminderId: 'r1' });
    expect(slack).toHaveBeenCalledTimes(2);
    expect(slack.mock.calls[0]![3]).toEqual({
      displayName: 'Acme Partners',
      logoUrl: 'https://cdn.example.com/logo.png',
    });
    expect(state.orgReads).toBe(1);
  });

  it('without a display name a normal channel gets no name, as announcements do', async () => {
    state.org = { name: 'Acme Ltd', displayName: null, logoUrl: null };
    await processReminder({ reminderId: 'r1' });
    expect(slack.mock.calls[0]![3]).toEqual({ displayName: null, logoUrl: null });
  });

  it('without a display name a shared channel falls back to the organisation name', async () => {
    state.org = { name: 'Acme Ltd', displayName: null, logoUrl: null };
    state.shared = true;
    await processReminder({ reminderId: 'r1' });
    expect(slack.mock.calls[0]![3]).toEqual({ displayName: 'Acme Ltd', logoUrl: null });
  });

  it('still sends to every channel when the organisation cannot be read', async () => {
    state.orgFails = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await processReminder({ reminderId: 'r1' });
    expect(slack).toHaveBeenCalledTimes(2);
    expect(slack.mock.calls[0]![3]).toEqual({ displayName: null, logoUrl: null });
    expect(state.orgReads).toBe(1);
  });

  it('still sends when the organisation is missing', async () => {
    state.org = null;
    await processReminder({ reminderId: 'r1' });
    expect(slack).toHaveBeenCalledTimes(2);
  });

  it('a shared Slack bot, which has no token of its own, still gets the name', async () => {
    state.meta = { sharedBot: true };
    await processReminder({ reminderId: 'r1' });
    expect(slack.mock.calls[0]![0]).toBe('');
    expect(slack.mock.calls[0]![3]).toMatchObject({ displayName: 'Acme Partners' });
  });

  it('Telegram gets the name for its first line', async () => {
    state.platform = 'telegram';
    state.meta = { sharedBot: true, showNameLine: true };
    await processReminder({ reminderId: 'r1' });
    expect(telegram).toHaveBeenCalled();
    expect(telegram.mock.calls[0]![3]).toMatchObject({ displayName: 'Acme Partners' });
  });
});
