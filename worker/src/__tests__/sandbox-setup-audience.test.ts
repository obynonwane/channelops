import { describe, it, expect, vi, beforeEach } from 'vitest';

const inserts: Array<{ table: unknown; values: Record<string, unknown> }> = [];
let existingChannel: unknown;

vi.mock('../db/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../db/index.js')>();
  const tx = {
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => {
        inserts.push({ table, values });
        return {
          onConflictDoNothing: async () => undefined,
          returning: async () => [{ id: 'channel-1' }],
          then: (resolve: (v: unknown) => unknown) => resolve(undefined),
        };
      },
    }),
    query: { audiences: { findFirst: async () => ({ id: 'audience-1' }) } },
  };
  const fakeDb = {
    query: {
      channels: { findFirst: async () => existingChannel },
      platformConnections: { findFirst: async () => ({ id: 'conn-1', platform: 'slack' }) },
    },
    transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx),
  };
  return { ...actual, createDb: () => fakeDb };
});

import { channelAudiences, channels } from '../db/index.js';
import { processSandboxSetup } from '../processors/sandbox-setup.js';

beforeEach(() => {
  inserts.length = 0;
  existingChannel = undefined;
  process.env['DATABASE_URL'] = 'postgres://unused';
});

describe('sandbox setup', () => {
  it('puts the new test channel in the Sandbox audience', async () => {
    await processSandboxSetup({ platformConnectionId: 'conn-1', orgId: 'org-1' });
    expect(inserts.find((i) => i.table === channels)?.values['env']).toBe('test');
    expect(inserts.find((i) => i.table === channelAudiences)?.values).toEqual({
      channelId: 'channel-1',
      audienceId: 'audience-1',
    });
  });

  it('does nothing when the connection already has a test channel', async () => {
    existingChannel = { id: 'old' };
    await processSandboxSetup({ platformConnectionId: 'conn-1', orgId: 'org-1' });
    expect(inserts).toEqual([]);
  });
});
