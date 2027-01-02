/** Every WhatsApp channel, official or linked, is sent by channel-dispatch, never inline. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  set: vi.fn(),
  sendEmail: vi.fn(),
  charge: vi.fn(),
  refund: vi.fn(),
  release: vi.fn(),
  failed: vi.fn(),
  hold: vi.fn(),
  dispatch: vi.fn(),
  telegram: vi.fn(),
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: h.sendEmail }));
vi.mock('../senders/telegram.js', () => ({ sendTelegramMessage: h.telegram }));
vi.mock('../lib/held-sends.js', () => ({ holdForCredits: h.hold }));
vi.mock('../lib/credit-holds.js', () => ({ releaseHolds: h.release }));
vi.mock('../lib/channel-disconnect.js', () => ({ recordFailedSend: h.failed }));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../queues/index.js', () => ({ channelDispatchQueue: { add: h.dispatch } }));
vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: h.refund, spendCredits: vi.fn() }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: h.charge,
}));
vi.mock('../db/index.js', () => {
  const tables = [
    'announcements',
    'channels',
    'channelSpaceAssignments',
    'variants',
    'deliveryLog',
    'platformConnections',
    'orgs',
    'users',
    'whatsappSessions',
    'frequencyLog',
    'partners',
    'announcementAcks',
    'spaces',
    'orgEmailDomains',
  ];
  return {
    createDb: vi.fn(() => ({
      query: {
        ...Object.fromEntries(tables.map((t) => [t, { findFirst: h.findFirst, findMany: h.findMany }])),
        blockList: { findFirst: vi.fn().mockResolvedValue(undefined) },
      },
      update: vi.fn(() => ({ set: h.set })),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0, channelId: 'ch-1' }]) })),
      })),
    })),
    getSystemSetting: vi.fn().mockResolvedValue('9'),
    ...Object.fromEntries(tables.map((t) => [t, {}])),
    blockList: {},
  };
});

import { processAnnouncement } from '../processors/announcement.js';

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: 'sp-1',
  createdBy: 'creator',
  payerUserId: 'payer-1',
  localTimeSend: false,
  sendAt: null as Date | null,
  trackLinks: false,
  requestAck: false,
  emailDomainId: null,
  emailSubject: null,
};
const channel = {
  id: 'ch-1',
  platform: 'slack',
  env: 'live',
  externalId: 'C1',
  platformConnectionId: 'pc-1',
  partnerId: null,
};

function arrange(connection: unknown, platform = 'slack') {
  const rows = [
    announcement,
    { name: 'T', emergencyStopActive: false },
    { emailDomainId: null, emailFromAddress: '', emailFromName: '' },
    null,
    { id: 'v1', announcementId: 'ann-1', platform, payload: { title: 'Hi', text: 'There' } },
    connection,
  ];
  let i = 0;
  h.findFirst.mockImplementation(async () => rows[i++] ?? null);
  let call = 0;
  h.findMany.mockImplementation(async () => (call++ === 0 ? [{ channelId: 'ch-1' }] : [{ ...channel, platform }]));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.failed.mockResolvedValue(false);
});

describe('WhatsApp channels in a send', () => {
  it.each([
    ['an official number', { id: 'pc-1', meta: { token: 'enc', phoneNumberId: 'P1' } }],
    ['a linked number, which has no token', { id: 'pc-1', meta: { method: 'linked' } }],
  ])('hands %s to channel-dispatch and sends nothing itself', async (_name, connection) => {
    arrange(connection, 'whatsapp');
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.dispatch).toHaveBeenCalledWith('channel-dispatch', {
      announcementId: 'ann-1',
      channelId: 'ch-1',
      env: 'live',
    });
    expect(h.charge).not.toHaveBeenCalled();
    expect(h.set).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });
});
