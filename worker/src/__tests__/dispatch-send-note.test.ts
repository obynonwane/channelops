import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const { mockFindFirst, mockUpdate, mockInsert, sendTelegram, emit, notify } = vi.hoisted(() => ({
  emit: vi.fn().mockResolvedValue(undefined),
  notify: vi.fn().mockResolvedValue(undefined),
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  sendTelegram: vi.fn(),
}));

vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: emit }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: notify }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: sendTelegram }));
vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: new Proxy(
      {},
      {
        get: (_target, table) => ({
          findFirst: mockFindFirst,
          findMany: vi.fn().mockResolvedValue(table === 'channelSpaceAssignments' ? [{ spaceId: 'space-1' }] : []),
        }),
      },
    ),
    update: mockUpdate,
    insert: mockInsert,
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ cnt: 0 }]) })) })),
  })),
  announcements: {},
  orgs: {},
  channels: {},
  channelHealth: {},
  channelSpaceAssignments: {},
  variants: {},
  platformConnections: {},
  partners: {},
  deliveryLog: {},
  frequencyLog: {},
  brandedReachSubscriptions: {},
  decryptSecret: vi.fn((s: string) => s),
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';
import { DeadChannelError } from '../lib/send-errors.js';

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: null,
  createdBy: null,
  sendAt: null,
  status: 'approved',
  attachmentUrls: [],
  requestAck: false,
};
const org = {
  name: 'TestOrg',
  displayName: 'Test Org',
  logoUrl: null,
  emailFromName: null,
  emergencyStopActive: false,
};
const channel = {
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform: 'telegram',
  env: 'test',
  externalId: '-100',
  partnerId: null,
};
const variant = { announcementId: 'ann-1', platform: 'telegram', payload: { title: 'Hello', text: 'World' } };
const connection = { id: 'pc-1', status: 'active', meta: { token: 'enc' } };

const deliverySet = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  deliverySet.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  mockUpdate.mockReturnValue({ set: deliverySet });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  const rows = [announcement, org, channel, null, variant, connection];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
});

describe('channel-dispatch: a sender that reports a note', () => {
  it('stores the note on the delivery, which stays sent', async () => {
    sendTelegram.mockResolvedValue({ messageId: 'm1', note: 'Sent, but 1 of 1 attachment did not arrive: x.pdf.' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' });

    expect(deliverySet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'sent',
        messageId: 'm1',
        error: 'Sent, but 1 of 1 attachment did not arrive: x.pdf.',
      }),
    );
  });

  it('stores no error when the sender has no note', async () => {
    sendTelegram.mockResolvedValue({ messageId: 'm1' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' });

    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent', messageId: 'm1', error: null }));
  });
});

describe('channel-dispatch: the ids of a split message', () => {
  it('stores every part id on the delivery', async () => {
    sendTelegram.mockResolvedValue({ messageId: 'm1', messageIds: ['m1', 'm2'] });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' });
    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ messageId: 'm1', messageIds: ['m1', 'm2'] }));
  });
});

describe('channel-dispatch: a channel that is gone', () => {
  const healthValues = vi.fn();

  beforeEach(() => {
    healthValues.mockReturnValue({
      onConflictDoUpdate: vi.fn().mockResolvedValue([]),
    });
    mockInsert.mockReturnValue({ values: healthValues });
  });

  it('records the reason, marks the channel disconnected, tells the org once, and still fails the job', async () => {
    sendTelegram.mockRejectedValue(new DeadChannelError('The bot was removed from this Telegram group.'));
    await expect(
      processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' }),
    ).rejects.toBeInstanceOf(DeadChannelError);
    expect(deliverySet).toHaveBeenCalledWith({
      status: 'failed',
      error: 'The bot was removed from this Telegram group.',
    });
    expect(healthValues).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'ch-1', status: 'disconnected' }));
    expect(emit).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledOnce();
  });

  it('does not mark the channel disconnected for an ordinary failure', async () => {
    sendTelegram.mockRejectedValue(new Error('boom'));
    await expect(processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' })).rejects.toThrow(
      'boom',
    );
    expect(healthValues).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });
});
