import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  channels: {},
  channelHealth: {},
  channelSpaceAssignments: {},
  platformConnections: {},
  decryptSecret: vi.fn((s: string) => s.replace(/^enc:/, '')),
}));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/channel-health-checks.js', async (orig) => ({
  ...(await orig<typeof import('../lib/channel-health-checks.js')>()),
  checkTelegramBot: vi.fn().mockResolvedValue('ok'),
  checkTelegramChat: vi.fn().mockResolvedValue('healthy'),
}));

import { processChannelHealth } from '../processors/channel-health.js';
import { createDb } from '../db/index.js';

const written: Array<Record<string, unknown>> = [];
const upsert = () => {
  const chain = {
    values: vi.fn((v: Record<string, unknown>) => {
      written.push(v);
      return chain;
    }),
    onConflictDoUpdate: vi.fn().mockResolvedValue([]),
  };
  return chain;
};

const mockDb = {
  insert: vi.fn(),
  update: vi.fn(),
  query: {
    channels: { findFirst: vi.fn() },
    platformConnections: { findFirst: vi.fn() },
    channelHealth: { findFirst: vi.fn() },
    channelSpaceAssignments: { findMany: vi.fn() },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  written.length = 0;
  vi.mocked(createDb).mockReturnValue(mockDb as unknown as ReturnType<typeof createDb>);
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/test');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'shared-token');
  mockDb.insert.mockImplementation(upsert);
  mockDb.update.mockReturnValue({ set: () => ({ where: vi.fn().mockResolvedValue([]) }) });
  mockDb.query.channelSpaceAssignments.findMany.mockResolvedValue([]);
  mockDb.query.channels.findFirst.mockResolvedValue({
    id: 'ch-1',
    orgId: 'org-1',
    platform: 'telegram',
    name: 'Partners',
    env: 'live',
    externalId: '-100123',
    platformConnectionId: 'conn-1',
  });
  mockDb.query.platformConnections.findFirst.mockResolvedValue({ id: 'conn-1', meta: { sharedBot: true } });
});

describe('Telegram group the user disconnected', () => {
  it('stays disconnected while the bot can still reach the group', async () => {
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'disconnected' });
    await processChannelHealth({ channelId: 'ch-1' });
    expect(written.at(-1)?.['status']).not.toBe('connected');
  });

  it('is marked connected when it was connected and the bot can reach it', async () => {
    mockDb.query.channelHealth.findFirst.mockResolvedValue({ status: 'connected' });
    await processChannelHealth({ channelId: 'ch-1' });
    expect(written.at(-1)?.['status']).toBe('connected');
  });
});
