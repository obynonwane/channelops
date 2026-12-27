/** The first send of an announcement leaves a customer's own Slack app under its own name and picture. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  set: vi.fn(),
  sendEmail: vi.fn(),
  sendSlack: vi.fn(),
  charge: vi.fn(),
  refund: vi.fn(),
  release: vi.fn(),
  failed: vi.fn(),
  hold: vi.fn(),
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: h.sendEmail }));
vi.mock('../senders/slack.js', () => ({ sendSlackMessage: h.sendSlack }));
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
      query: Object.fromEntries(tables.map((t) => [t, { findFirst: h.findFirst, findMany: h.findMany }])),
      update: vi.fn(() => ({ set: h.set })),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0, channelId: 'ch-1' }]) })),
      })),
    })),
    getSystemSetting: vi.fn().mockResolvedValue('9'),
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
  platform: 'slack',
  env: 'live',
  externalId: 'C1',
  platformConnectionId: 'pc-1',
  partnerId: null,
};
const org = {
  name: 'Acme',
  displayName: 'Acme Updates',
  logoUrl: 'https://cdn.example.com/acme.png',
  emergencyStopActive: false,
};

function arrange(meta: Record<string, unknown>) {
  const rows = [
    announcement,
    org,
    { emailDomainId: null, emailFromAddress: '', emailFromName: '' },
    null,
    { id: 'v1', announcementId: 'ann-1', platform: 'slack', payload: { title: 'Hi', text: 'There' } },
    { id: 'pc-1', meta },
  ];
  let i = 0;
  h.findFirst.mockImplementation(async () => rows[i++] ?? null);
  let call = 0;
  h.findMany.mockImplementation(async () => (call++ === 0 ? [{ channelId: 'ch-1' }] : [channel]));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.sendSlack.mockResolvedValue({ messageId: '1.2' });
  h.charge.mockResolvedValue(null);
  h.failed.mockResolvedValue(false);
});

describe('announcement send — whose name and picture the message carries', () => {
  it('leaves an own Slack app under its own name and picture', async () => {
    arrange({ ownApp: true, authType: 'oauth', token: 't' });
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.sendSlack).toHaveBeenCalledTimes(1);
    expect(h.sendSlack.mock.calls[0]![3]).toMatchObject({ displayName: null, logoUrl: null });
  });

  it('sends through the shared Slack app under the organisation name and picture', async () => {
    arrange({ authType: 'oauth', token: 't' });
    await processAnnouncement({ announcementId: 'ann-1', env: 'live' } as never);
    expect(h.sendSlack.mock.calls[0]![3]).toMatchObject({
      displayName: 'Acme Updates',
      logoUrl: 'https://cdn.example.com/acme.png',
    });
  });
});
