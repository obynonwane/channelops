/** The first send of an announcement pays from the payer's wallet for each message, and refunds a failed one. */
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
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: h.sendEmail }));
vi.mock('../lib/held-sends.js', () => ({ holdForCredits: h.hold }));
vi.mock('../lib/credit-holds.js', () => ({ releaseHolds: h.release }));
vi.mock('../lib/channel-disconnect.js', () => ({ recordFailedSend: h.failed }));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../queues/index.js', () => ({ channelDispatchQueue: { add: vi.fn() } }));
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

import { NotEnoughCredits } from '../lib/credit-spend.js';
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
  platform: 'email',
  env: 'live',
  externalId: 'p@example.com',
  platformConnectionId: 'pc-1',
  partnerId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.sendEmail.mockResolvedValue({ messageId: 'm1' });
  h.charge.mockResolvedValue({ orgId: 'org-1', userId: 'payer-1', type: 'email', reference: 'r' });
  h.failed.mockResolvedValue(false);
  h.findFirst.mockImplementation(async () => null);
  const rows = [
    [
      announcement,
      { name: 'T', emergencyStopActive: false },
      { emailDomainId: null, emailFromAddress: '', emailFromName: '' },
      null,
    ],
    [
      { id: 'v1', announcementId: 'ann-1', platform: 'email', payload: { title: 'Hi', text: 'There' } },
      { id: 'pc-1', meta: { fromEmail: 'f@example.com', token: 't' } },
    ],
  ].flat();
  let i = 0;
  h.findFirst.mockImplementation(async () => rows[i++] ?? null);
  h.findMany.mockImplementation(async () => [{ channelId: 'ch-1' }]);
});

const arrangeChannels = () => {
  let call = 0;
  h.findMany.mockImplementation(async () => (call++ === 0 ? [{ channelId: 'ch-1' }] : [channel]));
};

describe('announcement send credits', () => {
  it('pays from the payer before each message, and sends it', async () => {
    arrangeChannels();
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.charge).toHaveBeenCalledTimes(1);
    expect(h.charge.mock.calls[0]![1]).toMatchObject({ send: { payerUserId: 'payer-1' }, platform: 'email' });
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(h.refund).not.toHaveBeenCalled();
  });

  it('gives back the credits set aside for a scheduled send before it pays for the first message', async () => {
    arrangeChannels();
    const order: string[] = [];
    h.release.mockImplementation(async () => void order.push('release'));
    h.charge.mockImplementation(async () => {
      order.push('charge');
      return { orgId: 'org-1', userId: 'payer-1', type: 'email', reference: 'r' };
    });
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.release).toHaveBeenCalledWith(expect.anything(), 'ann-1');
    expect(order).toEqual(['release', 'charge']);
  });

  it('sets nothing free for a test send, which is never set aside', async () => {
    arrangeChannels();
    await processAnnouncement({ announcementId: 'ann-1', env: 'test' } as never);
    expect(h.release).not.toHaveBeenCalled();
  });

  it('refunds a message the provider failed to send', async () => {
    arrangeChannels();
    h.sendEmail.mockRejectedValue(new Error('provider down'));
    await expect(processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never)).rejects.toThrow();
    expect(h.refund).toHaveBeenCalledTimes(1);
  });

  it('sends nothing to a channel whose payer is short, and says why on the delivery row', async () => {
    arrangeChannels();
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', error: 'Not enough email credits: short by 1.' }),
    );
  });

  it('holds a scheduled send whose payer is short, instead of failing it', async () => {
    announcement.sendAt = new Date('2026-12-01T08:00:00Z');
    h.findFirst.mockReset();
    const rows = [
      announcement,
      { name: 'T', emergencyStopActive: false },
      { emailDomainId: null, emailFromAddress: '', emailFromName: '' },
      null,
      { id: 'v1', announcementId: 'ann-1', platform: 'email', payload: { title: 'Hi', text: 'There' } },
      { id: 'pc-1', meta: { fromEmail: 'f@example.com', token: 't' } },
    ];
    let i = 0;
    h.findFirst.mockImplementation(async () => rows[i++] ?? null);
    arrangeChannels();
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.hold).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        orgId: 'org-1',
        announcementId: 'ann-1',
        channelId: 'ch-1',
        payerUserId: 'payer-1',
        reason: 'Not enough email credits: short by 1.',
      }),
    );
    expect(h.set).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    announcement.sendAt = null;
  });

  it('sends nothing for an organisation that is read-only, and holds a scheduled send', async () => {
    announcement.sendAt = new Date('2026-12-01T08:00:00Z');
    h.findFirst.mockReset();
    const rows = [announcement, { name: 'T', emergencyStopActive: false, readOnlyAt: new Date(Date.now() - 1000) }];
    let i = 0;
    h.findFirst.mockImplementation(async () => rows[i++] ?? null);
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.charge).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'held' }));
    announcement.sendAt = null;
  });

  it('fails the deliveries of a read-only organisation when the send was not scheduled', async () => {
    h.findFirst.mockReset();
    const rows = [announcement, { name: 'T', emergencyStopActive: false, readOnlyAt: new Date(Date.now() - 1000) }];
    let i = 0;
    h.findFirst.mockImplementation(async () => rows[i++] ?? null);
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent' }));
  });
});
