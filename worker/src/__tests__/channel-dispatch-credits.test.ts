/** A send through channel-dispatch (retries, local-time sends, SMS credits) pays from the payer's wallet. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  set: vi.fn(),
  sendEmail: vi.fn(),
  charge: vi.fn(),
  refund: vi.fn(),
  enforced: vi.fn(),
  fetch: vi.fn(),
  hold: vi.fn(),
  open: vi.fn(),
}));

vi.mock('../senders/email.js', () => ({ sendEmailMessage: h.sendEmail }));
vi.mock('../lib/held-sends.js', () => ({ holdForCredits: h.hold }));
vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: h.refund, spendCredits: vi.fn() }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: h.charge,
  creditsEnforced: h.enforced,
}));
vi.mock('../db/index.js', () => {
  const none = {};
  const tables = [
    'announcements',
    'orgs',
    'channels',
    'channelHealth',
    'variants',
    'platformConnections',
    'partners',
    'announcementLangVariants',
    'spaces',
    'users',
    'brandedReachSubscriptions',
    'blockList',
    'smsNumbers',
    'deliveryLog',
    'frequencyLog',
    'whatsappSessions',
    'whatsappTemplates',
    'partnerFieldDefinitions',
    'partnerCustomFields',
    'creditRates',
    'orgEmailDomains',
  ];
  return {
    createDb: vi.fn(() => {
      const db: Record<string, unknown> = {
        query: Object.fromEntries(
          tables.map((t) => [t, { findFirst: h.findFirst, findMany: vi.fn().mockResolvedValue([]) }]),
        ),
        update: h.update,
        insert: h.insert,
        select: vi.fn(() => ({
          from: vi.fn(() => ({ where: vi.fn().mockImplementation(async () => [{ cnt: h.open() }]) })),
        })),
        transaction: (fn: (tx: unknown) => unknown) => fn(db),
      };
      return db;
    }),
    decryptSecret: (s: string) => s,
    ...Object.fromEntries(tables.map((t) => [t, none])),
  };
});

import { NotEnoughCredits } from '../lib/credit-spend.js';
import { processChannelDispatch } from '../processors/channel-dispatch.js';

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  createdBy: null,
  payerUserId: 'payer-1',
  attachmentUrls: [],
  sendAt: null,
};
const org = { name: 'T', displayName: 'T', logoUrl: null, emailFromName: null, emergencyStopActive: false };
const channel = (platform: string, externalId: string) => ({
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform,
  env: 'live',
  externalId,
  partnerId: null,
});
const variant = (platform: string) => ({ announcementId: 'ann-1', platform, payload: { title: 'Hi', text: 'There' } });
const job = { announcementId: 'ann-1', channelId: 'ch-1', env: 'live' };

function arrange(rows: unknown[]) {
  let i = 0;
  h.findFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
}
const emailRows = () => [
  announcement,
  org,
  channel('email', 'p@example.com'),
  null,
  variant('email'),
  { id: 'pc-1', status: 'active', meta: { fromEmail: 'from@example.com', token: 't' } },
  null,
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  h.update.mockReturnValue({ set: h.set });
  h.insert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  h.sendEmail.mockResolvedValue({ messageId: 'm1' });
  h.charge.mockResolvedValue({ orgId: 'org-1', userId: 'payer-1', type: 'email', reference: 'r' });
  h.refund.mockResolvedValue(undefined);
  h.enforced.mockResolvedValue(true);
  h.open.mockReturnValue(1);
});

describe('channel-dispatch credits', () => {
  it('pays from the announcement payer before the provider is called', async () => {
    arrange(emailRows());
    const order: string[] = [];
    h.charge.mockImplementation(async () => (order.push('charge'), { type: 'email' }));
    h.sendEmail.mockImplementation(async () => (order.push('send'), { messageId: 'm1' }));
    await processChannelDispatch(job);
    expect(order).toEqual(['charge', 'send']);
    expect(h.charge.mock.calls[0]![1]).toMatchObject({
      send: { payerUserId: 'payer-1' },
      platform: 'email',
      externalId: 'p@example.com',
      reference: expect.stringContaining('ann-1:ch-1'),
    });
    expect(h.refund).not.toHaveBeenCalled();
  });

  it('refunds when the provider fails', async () => {
    arrange(emailRows());
    h.sendEmail.mockRejectedValue(new Error('provider down'));
    await expect(processChannelDispatch(job)).rejects.toThrow('provider down');
    expect(h.refund).toHaveBeenCalledTimes(1);
  });

  it('does not refund a message the provider already accepted when a later write fails', async () => {
    arrange(emailRows());
    h.set.mockReturnValue({ where: vi.fn().mockRejectedValue(new Error('db write failed')) });
    await expect(processChannelDispatch(job)).rejects.toThrow('db write failed');
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
    expect(h.refund).not.toHaveBeenCalled();
  });

  it('sends nothing when the wallet is short, and records the plain reason on the delivery row', async () => {
    arrange(emailRows());
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await expect(processChannelDispatch(job)).resolves.toBeUndefined();
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', error: 'Not enough email credits: short by 1.' }),
    );
  });

  it('holds a scheduled send when the wallet is short, instead of failing it', async () => {
    announcement.sendAt = new Date('2026-12-01T08:00:00Z') as never;
    arrange(emailRows());
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await expect(processChannelDispatch(job)).resolves.toBeUndefined();
    expect(h.hold).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orgId: 'org-1', announcementId: 'ann-1', payerUserId: 'payer-1' }),
    );
    expect(h.set).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    announcement.sendAt = null as never;
  });

  it('sends nothing for a read-only organisation, and holds a scheduled send', async () => {
    announcement.sendAt = new Date('2026-12-01T08:00:00Z') as never;
    const readOnlyOrg = { ...org, readOnlyAt: new Date(Date.now() - 1000) };
    arrange([announcement, readOnlyOrg]);
    await expect(processChannelDispatch(job)).resolves.toBeUndefined();
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.charge).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'held' }));
    announcement.sendAt = null as never;
  });

  it('finishes the announcement when a read-only stop fails the last waiting delivery', async () => {
    arrange([announcement, { ...org, readOnlyAt: new Date(Date.now() - 1000) }]);
    h.open.mockReturnValue(0);
    await processChannelDispatch(job);
    expect(h.sendEmail).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent' }));
  });

  it('charges an SMS on ChannelOps own number from the wallet, and no longer touches the old balance table', async () => {
    const smsRows = [
      announcement,
      org,
      channel('sms', '+14155550100'),
      null,
      variant('sms'),
      { id: 'pc-1', status: 'active', meta: {} },
      null, // branded reach
      null, // block list
      { id: 'n1', orgId: 'org-1', phoneNumber: '+14155550000', status: 'active' },
    ];
    arrange(smsRows);
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'AC1');
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'tok');
    vi.stubGlobal('fetch', h.fetch.mockResolvedValue({ ok: true, json: async () => ({ sid: 'SM1' }) }));
    await processChannelDispatch(job);
    expect(h.charge.mock.calls[0]![1]).toMatchObject({ platform: 'sms', ownAccount: false });
    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(h.set).not.toHaveBeenCalledWith(expect.objectContaining({ balance: expect.anything() }));
  });
});
