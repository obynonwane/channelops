/** The main send skips an email address that is on the organisation's block list and records why. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  blockFind: vi.fn(),
  set: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: h.sendEmail }));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/held-sends.js', () => ({ holdForCredits: vi.fn() }));
vi.mock('../lib/credit-holds.js', () => ({ releaseHolds: vi.fn() }));
vi.mock('../lib/channel-disconnect.js', () => ({ recordFailedSend: vi.fn().mockResolvedValue(false) }));
vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: vi.fn(), spendCredits: vi.fn() }));
vi.mock('../queues/index.js', () => ({ channelDispatchQueue: { add: vi.fn() } }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: vi.fn(),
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
        blockList: { findFirst: h.blockFind },
      },
      update: vi.fn(() => ({ set: h.set })),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0, channelId: 'ch-1' }]) })),
      })),
    })),
    getSystemSetting: vi.fn().mockResolvedValue('9'),
    blockList: {},
    ...Object.fromEntries(tables.map((t) => [t, {}])),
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
  platform: 'email',
  env: 'live',
  externalId: 'Partner@Partner.example',
  platformConnectionId: 'pc-1',
  partnerId: null,
};
const connection = { id: 'pc-1', meta: { token: 't', fromEmail: 'conn@connection.example', fromName: 'C' } };

function arrange() {
  const rows = [
    announcement,
    { name: 'T', emergencyStopActive: false },
    { emailDomainId: null, emailFromAddress: '', emailFromName: '' },
    null,
    { id: 'v1', announcementId: 'ann-1', platform: 'email', payload: { title: 'Hi', text: 'There' } },
    connection,
  ];
  let i = 0;
  h.findFirst.mockImplementation(async () => rows[i++] ?? null);
  let call = 0;
  h.findMany.mockImplementation(async () => {
    const n = call++;
    if (n === 0) return [{ channelId: 'ch-1' }];
    if (n === 1) return [channel];
    return [];
  });
}

const run = () => processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.sendEmail.mockResolvedValue({ messageId: 'm1' });
});

describe('an email channel on the block list in the main send', () => {
  it.each([['bounce'], ['complaint'], ['unsubscribe'], ['manual']])(
    'is not sent to an address blocked for %s, and the delivery is recorded as skipped',
    async (reason) => {
      arrange();
      h.blockFind.mockResolvedValue({ id: 'b-1', reason });
      await run();
      expect(h.sendEmail).not.toHaveBeenCalled();
      expect(h.set).toHaveBeenCalledWith({ status: 'skipped', error: `Suppressed: ${reason}` });
    },
  );

  it('is sent to an address that is not blocked', async () => {
    arrange();
    h.blockFind.mockResolvedValue(undefined);
    await run();
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
  });
});
