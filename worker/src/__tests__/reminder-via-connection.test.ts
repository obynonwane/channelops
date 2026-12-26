/** A reminder goes out through the bot chosen for it, under that bot's look, and only while the bot is in the group (ADR 0033). */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { telegram, state } = vi.hoisted(() => ({
  telegram: vi.fn(),
  state: { look: [] as unknown[], connectionAsked: [] as string[], shared: false },
}));

vi.mock('../db/index.js', () => {
  return {
    createDb: () => ({
      query: {
        reminderConfigs: {
          findFirst: async () => ({
            id: 'r1',
            orgId: 'o1',
            spaceId: 's1',
            status: 'active',
            deadlineAt: null,
            maxSends: 5,
            attachmentUrls: [],
            title: 'Check in',
            message: 'Please confirm',
            viaConnections: { telegram: 'pc2' },
          }),
        },
        reminderTargets: {
          findMany: async () => [
            {
              id: 't-c1',
              status: 'pending',
              sendCount: 0,
              channel: {
                id: 'c1',
                orgId: 'o1',
                platform: 'telegram',
                externalId: '-100',
                platformConnectionId: 'pc1',
                removedAt: null,
                isShared: state.shared,
              },
            },
          ],
          findFirst: async () => null,
        },
        platformConnections: {
          findFirst: async () => ({
            id: 'pc2',
            orgId: 'o1',
            platform: 'telegram',
            meta: { sharedBot: false, token: '123:second' },
          }),
        },
        orgs: { findFirst: async () => ({ name: 'Acme', displayName: 'Acme Partners', logoUrl: null }) },
      },
      select: () => ({
        from: () => ({ where: () => Object.assign(Promise.resolve(state.look), { limit: async () => [] }) }),
      }),
      insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
    }),
    channels: {},
    platformConnections: {},
    reminderConfigs: {},
    reminderTargets: {},
    orgs: {},
    connectionBrandings: {},
    channelConnections: {},
    decryptSecret: (v: string) => v,
  };
});
vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: async () => false }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: telegram }));

import { processReminder } from '../processors/reminder.js';
import { clearLookCache } from '../lib/via-connection.js';

const answers = (body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve(body) }));

beforeEach(() => {
  clearLookCache();
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  state.shared = false;
  state.look = [{ spaceId: null, displayName: 'Second Look', logoUrl: 'https://cdn.example.com/b.png' }];
});

describe('reminder through a chosen bot', () => {
  it('sends with the chosen bot token under that bot look', async () => {
    answers({ ok: true, result: { status: 'member' } });
    await processReminder({ reminderId: 'r1' });
    expect(telegram).toHaveBeenCalledTimes(1);
    expect(telegram.mock.calls[0]![0]).toBe('123:second');
    expect(telegram.mock.calls[0]![3]).toEqual({
      displayName: 'Second Look',
      logoUrl: 'https://cdn.example.com/b.png',
    });
  });

  it('leaves an own bot under its own name when it has no look set', async () => {
    answers({ ok: true, result: { status: 'member' } });
    state.look = [];
    await processReminder({ reminderId: 'r1' });
    expect(telegram.mock.calls[0]![3]).toEqual({ displayName: null, logoUrl: null });
  });

  it('names the organisation, without its logo, on a shared channel reached by an own bot with no look', async () => {
    answers({ ok: true, result: { status: 'member' } });
    state.look = [];
    state.shared = true;
    await processReminder({ reminderId: 'r1' });
    expect(telegram.mock.calls[0]![3]).toEqual({ displayName: 'Acme Partners', logoUrl: null });
  });

  it('prefers the Space look over the bot look', async () => {
    answers({ ok: true, result: { status: 'member' } });
    state.look = [
      { spaceId: null, displayName: 'Second Look', logoUrl: null },
      { spaceId: 's1', displayName: 'Space Look', logoUrl: null },
    ];
    await processReminder({ reminderId: 'r1' });
    expect(telegram.mock.calls[0]![3]).toEqual({ displayName: 'Space Look', logoUrl: null });
  });

  it('does not send to a group the bot has left', async () => {
    answers({ ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the group chat' });
    await processReminder({ reminderId: 'r1' });
    expect(telegram).not.toHaveBeenCalled();
  });
});
