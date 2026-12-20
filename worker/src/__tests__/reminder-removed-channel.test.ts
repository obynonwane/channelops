/** A reminder never posts to a channel the organisation removed; its target is opted out so the reminder can end. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { send, updates } = vi.hoisted(() => ({ send: vi.fn(), updates: [] as unknown[] }));
const channel = { id: 'c1', platform: 'slack', externalId: 'C1', platformConnectionId: 'pc1', removedAt: new Date() };

vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      reminderConfigs: {
        findFirst: async () => ({ id: 'r1', orgId: 'o1', status: 'active', deadlineAt: null, maxSends: 5 }),
      },
      reminderTargets: {
        findMany: async () => [{ id: 't1', status: 'pending', sendCount: 0, channel }],
        findFirst: async () => null,
      },
      platformConnections: { findFirst: async () => ({ id: 'pc1', meta: { token: 'enc:x' } }) },
    },
    update: () => ({ set: (v: unknown) => ({ where: async () => updates.push(v) }) }),
  }),
  channels: {},
  platformConnections: {},
  reminderConfigs: {},
  reminderTargets: {},
  decryptSecret: (v: string) => v,
}));
vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: async () => false }));
vi.mock('../senders/slack.js', () => ({ sendSlackMessage: send }));

import { processReminder } from '../processors/reminder.js';

beforeEach(() => {
  vi.clearAllMocks();
  updates.length = 0;
  vi.stubEnv('DATABASE_URL', 'postgres://x');
});

describe('reminder for a removed channel', () => {
  it('sends nothing and opts the target out', async () => {
    await processReminder({ reminderId: 'r1' });
    expect(send).not.toHaveBeenCalled();
    expect(updates).toContainEqual({ status: 'opted_out' });
  });
});
