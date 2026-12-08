import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFindFirst, mockUpdate, mockInsert, sendTelegram } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  sendTelegram: vi.fn(),
}));

vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: sendTelegram }));
vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: new Proxy(
      {},
      {
        get: () => ({ findFirst: mockFindFirst, findMany: vi.fn().mockResolvedValue([]) }),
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
  variants: {},
  platformConnections: {},
  partners: {},
  deliveryLog: {},
  frequencyLog: {},
  brandedReachSubscriptions: {},
  decryptSecret: vi.fn((s: string) => s),
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';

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
    sendTelegram.mockResolvedValue({ messageId: 'm1', note: 'Sent, but 1 of 1 attachments did not arrive: x.pdf.' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' });

    expect(deliverySet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'sent',
        messageId: 'm1',
        error: 'Sent, but 1 of 1 attachments did not arrive: x.pdf.',
      }),
    );
  });

  it('stores no error when the sender has no note', async () => {
    sendTelegram.mockResolvedValue({ messageId: 'm1' });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'test' });

    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent', messageId: 'm1', error: null }));
  });
});
