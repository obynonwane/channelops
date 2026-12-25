/**
 * A revoked Telegram bot is acted on wherever it is found: a later part of a message, a reminder, a correction and the
 * health check. The shared bot is ours, so a rejected token there never revokes a customer's connection.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const state = vi.hoisted(() => ({
  connectionMeta: {} as Record<string, unknown>,
  updates: [] as unknown[],
  inserts: [] as unknown[],
  siblings: [] as { id: string; env: string }[],
  channelEnv: 'live',
}));
const { sendTelegramMessage } = vi.hoisted(() => ({ sendTelegramMessage: vi.fn() }));

const channel = {
  id: 'c1',
  orgId: 'o1',
  name: 'Ops',
  platform: 'telegram',
  externalId: '-100',
  get env() {
    return state.channelEnv;
  },
  platformConnectionId: 'pc1',
  partnerId: 'p1',
};
const connection = () => ({ id: 'pc1', meta: state.connectionMeta });

vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      channels: { findFirst: async () => channel, findMany: async () => state.siblings },
      platformConnections: { findFirst: async () => connection() },
      channelHealth: { findFirst: async () => ({ status: 'connected' }), findMany: async () => [] },
      correctionLog: {
        findFirst: async () => ({
          id: 'k1',
          announcementId: 'a1',
          correctedSource: 'fix',
          correctionType: 'follow_up',
        }),
      },
      announcements: { findFirst: async () => ({ id: 'a1', orgId: 'o1', title: 'T', source: 'S', requestAck: false }) },
      deliveryLog: { findMany: async () => [{ channelId: 'c1', messageId: '10', messageIds: ['10'] }] },
      orgs: { findFirst: async () => ({ name: 'Acme', displayName: null, logoUrl: null }) },
      reminderConfigs: {
        findFirst: async () => ({
          id: 'r1',
          orgId: 'o1',
          status: 'active',
          env: 'live',
          deadlineAt: null,
          maxSends: 5,
          attachmentUrls: [],
          title: 'T',
          message: 'M',
        }),
      },
      reminderTargets: {
        findMany: async () => [{ id: 't1', status: 'pending', sendCount: 0, channel }],
        findFirst: async () => ({ id: 't1' }),
      },
    },
    update: () => ({ set: (v: unknown) => ({ where: async () => state.updates.push(v) }) }),
    insert: () => ({
      values: (v: unknown) => ({ onConflictDoUpdate: async () => state.inserts.push(v) }),
    }),
  }),
  channels: {},
  channelHealth: {},
  platformConnections: {},
  reminderConfigs: {},
  reminderTargets: {},
  announcements: {},
  correctionLog: {},
  deliveryLog: {},
  orgs: {},
  variants: {},
  announcementAcks: {},
  decryptSecret: (v: string) => v.replace(/^enc:/, ''),
}));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: async () => false }));
vi.mock('../senders/telegram.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendTelegramMessage,
}));

import { DeadChannelError } from '../lib/send-errors.js';
import { processReminder } from '../processors/reminder.js';
import { processCorrection } from '../processors/correction.js';
import { processChannelHealth } from '../processors/channel-health.js';

const { sendTelegramMessage: realSend } =
  await vi.importActual<typeof import('../senders/telegram.js')>('../senders/telegram.js');
const { recordDeadChannel: realRecordDeadChannel } =
  await vi.importActual<typeof import('../lib/channel-disconnect.js')>('../lib/channel-disconnect.js');

const revoked = () => new DeadChannelError('Telegram no longer accepts this bot.', 'connection');
const answer = (status: number, body: Record<string, unknown>) => ({
  ok: status < 400,
  status,
  json: async () => body,
  text: async () => '',
});
const connectionUpdates = () => state.updates.filter((u) => (u as { status?: string }).status === 'revoked');
const disconnectedRows = () => state.inserts.filter((i) => (i as { status?: string }).status === 'disconnected');

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'SHARED');
  state.updates.length = 0;
  state.inserts.length = 0;
  state.siblings = [];
  state.channelEnv = 'live';
  state.connectionMeta = { token: 'enc:OWN' };
  sendTelegramMessage.mockRejectedValue(revoked());
  mockFetch.mockReset();
});

describe('a later part of a message', () => {
  it('fails with the revoked-connection error instead of becoming a note on a sent delivery', async () => {
    mockFetch
      .mockResolvedValueOnce(answer(200, { ok: true, result: { message_id: 21 } }))
      .mockResolvedValueOnce(answer(401, { ok: false, error_code: 401, description: 'Unauthorized' }));
    const text = ['A'.repeat(3000), 'B'.repeat(3000)].join('\n\n');
    await expect(realSend('enc:OWN', '-100', { title: '', text })).rejects.toMatchObject({ scope: 'connection' });
  });
});

describe('a reminder', () => {
  it('records a dead channel instead of only logging it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await processReminder({ reminderId: 'r1' });
    expect(connectionUpdates()).toHaveLength(1);
  });
});

describe('a test channel', () => {
  it('is not recorded as dead by a reminder, since no health check brings it back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    state.channelEnv = 'test';
    await processReminder({ reminderId: 'r1' });
    expect(connectionUpdates()).toHaveLength(0);
  });
});

describe('a correction', () => {
  it('records a dead channel instead of only logging it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await processCorrection({ correctionId: 'k1' });
    expect(connectionUpdates()).toHaveLength(1);
  });
});

describe('recordDeadChannel', () => {
  const db = () => (async () => (await import('../db/index.js')).createDb('x'))();

  it('revokes the connection and disconnects the channel when the token is dead', async () => {
    expect(await realRecordDeadChannel(await db(), channel, revoked())).toBe(true);
    expect(connectionUpdates()).toHaveLength(1);
    expect(disconnectedRows().length).toBeGreaterThan(0);
  });

  it('does not revoke a connection that is the shared bot, which is ours', async () => {
    state.connectionMeta = { sharedBot: true };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await realRecordDeadChannel(await db(), channel, revoked())).toBe(true);
    expect(connectionUpdates()).toHaveLength(0);
    expect(disconnectedRows()).toHaveLength(0);
  });

  it('ignores an error that is not about a dead channel', async () => {
    expect(await realRecordDeadChannel(await db(), channel, new Error('timeout'))).toBe(false);
    expect(state.updates).toHaveLength(0);
  });
});

describe('the health check', () => {
  it('marks an own bot revoked, and its channel disconnected, when Telegram rejects the token', async () => {
    mockFetch.mockResolvedValue(answer(401, { ok: false, error_code: 401, description: 'Unauthorized' }));
    await processChannelHealth({ channelId: 'c1' });
    expect(connectionUpdates()).toHaveLength(1);
    expect(disconnectedRows().length).toBeGreaterThan(0);
  });

  it('leaves everything alone when the shared bot token is rejected, since that is not the customer', async () => {
    state.connectionMeta = { sharedBot: true };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch.mockResolvedValue(answer(401, { ok: false, error_code: 401, description: 'Unauthorized' }));
    await processChannelHealth({ channelId: 'c1' });
    expect(connectionUpdates()).toHaveLength(0);
    expect(disconnectedRows()).toHaveLength(0);
  });

  it('does not disconnect a channel because Telegram could not be reached', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));
    await processChannelHealth({ channelId: 'c1' });
    expect(disconnectedRows()).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });
});
