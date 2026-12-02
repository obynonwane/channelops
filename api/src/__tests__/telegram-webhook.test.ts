/**
 * Integration tests for the Telegram webhook endpoint.
 * Mocks DB, BullMQ queues, and fetch — no live database needed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const mockFindFirst = vi.fn();
const mockSelect = vi.fn();
const mockUpdate = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      channels: { findFirst: mockFindFirst, findMany: vi.fn().mockResolvedValue([]) },
      platformConnections: { findFirst: vi.fn().mockResolvedValue(null) },
    },
    select: mockSelect,
    update: mockUpdate,
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: 'conn-1' }]),
      }),
    }),
  }),
}));

vi.mock('../services/monitoring.js', () => ({ ingestMessage: vi.fn() }));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn().mockResolvedValue(null),
}));
vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-1', name: 'Test Group' }),
}));
vi.mock('../repositories/plan-limits.js', () => ({
  assertChannelLimit: vi.fn().mockResolvedValue(undefined),
  getOrgPlan: vi.fn().mockResolvedValue('starter'),
  getChannelLimit: vi.fn().mockResolvedValue(20),
  countOrgChannels: vi.fn().mockResolvedValue(0),
}));

import { app } from '../app.js';

async function post(body: unknown): Promise<Response> {
  return await app.fetch(
    new Request('http://localhost/webhooks/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'wh-secret' },
      body: JSON.stringify(body),
    }),
  );
}

function makeSelectChain(rows: unknown[] = []) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(rows),
    }),
  };
}

beforeEach(() => {
  process.env['TELEGRAM_BOT_TOKEN'] = 'fake-bot-token';
  process.env['TELEGRAM_WEBHOOK_SECRET'] = 'wh-secret';
  mockFetch.mockResolvedValue({
    json: () => Promise.resolve({ ok: true, result: { id: 1, username: 'TestBot' } }),
  });
  mockFindFirst.mockResolvedValue(null);
  mockSelect.mockImplementation(() => makeSelectChain([]));
  mockUpdate.mockImplementation(() => ({
    set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
  }));
});

afterEach(() => {
  delete process.env['TELEGRAM_BOT_TOKEN'];
  delete process.env['TELEGRAM_WEBHOOK_SECRET'];
  vi.clearAllMocks();
});

describe('POST /webhooks/telegram', () => {
  it('returns ok for empty update', async () => {
    const res = await post({});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('does not ingest unmonitored channel messages', async () => {
    const { ingestMessage } = await import('../services/monitoring.js');
    await post({
      message: {
        message_id: 1,
        chat: { id: '-1001', type: 'group', title: 'Test' },
        from: { id: 100, first_name: 'Alice' },
        text: 'Hello',
      },
    });
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('handles /start <code> for valid invite session', async () => {
    const { createInviteSession } = await import('../services/telegram-connector.js');
    const code = createInviteSession('org-test', null);

    const res = await post({
      message: {
        message_id: 10,
        chat: { id: '-2001', type: 'group', title: 'FastCo' },
        from: { id: 50, first_name: 'Charlie' },
        text: `/start ${code}`,
      },
    });
    expect(res.status).toBe(200);
    // fetch called at least once for getMe (getSharedBotInfo)
    expect(mockFetch).toHaveBeenCalled();
  });

  it('handles my_chat_member kicked without error', async () => {
    const res = await post({
      my_chat_member: {
        chat: { id: '-3001', type: 'group', title: 'Some Group' },
        new_chat_member: { status: 'kicked' },
      },
    });
    expect(res.status).toBe(200);
  });

  it('handles my_chat_member administrator event', async () => {
    const res = await post({
      my_chat_member: {
        chat: { id: '-4001', type: 'group', title: 'New Group' },
        new_chat_member: { status: 'administrator' },
      },
    });
    expect(res.status).toBe(200);
  });

  it('handles /connect command without code', async () => {
    const res = await post({
      message: {
        message_id: 20,
        chat: { id: '-5001', type: 'group', title: 'Some Group' },
        from: { id: 77, first_name: 'Dave' },
        text: '/connect',
      },
    });
    expect(res.status).toBe(200);
  });
});
