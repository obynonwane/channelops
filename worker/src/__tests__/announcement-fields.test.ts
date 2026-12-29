/** The main send fills each receiver's fields in the title, body and email subject, with one filler for the whole send. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { loadFiller } = vi.hoisted(() => ({
  loadFiller: vi.fn(async () => (text: string) => text.replace(/\{\{name\}\}/g, 'Ada')),
}));
vi.mock('../lib/fill-context.js', () => ({ loadFiller }));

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
  emailDomainId: null as string | null,
  emailSubject: 'Welcome {{name}}' as string | null,
  mergeFields: { name: { source: 'receiver_name' } },
};
const channel = {
  id: 'ch-1',
  name: 'Ada channel',
  platform: 'email',
  env: 'live',
  externalId: 'partner@partner.example',
  platformConnectionId: 'pc-1',
  partnerId: 'p-1',
};
const connection = {
  id: 'pc-1',
  meta: { token: 'stored-token', fromEmail: 'conn@connection.example', fromName: 'Connection Name' },
};

function arrange(over: { emailSubject?: string | null; variantPayload?: object } = {}) {
  const rows = [
    { ...announcement, ...('emailSubject' in over && { emailSubject: over.emailSubject }) },
    { name: 'T', emergencyStopActive: false },
    { emailDomainId: null, emailFromAddress: '', emailFromName: '' },
    null,
    {
      id: 'v1',
      announcementId: 'ann-1',
      platform: 'email',
      payload: { title: 'Hi {{name}}', text: 'Dear {{name}}, welcome.', ...over.variantPayload },
    },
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
const payloadSent = () => h.sendEmail.mock.calls[0]?.[3] as { title: string; text: string; subject?: string };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({
    where: vi.fn(() => Object.assign(Promise.resolve([]), { returning: vi.fn().mockResolvedValue([{ id: 'ann-1' }]) })),
  });
  h.failed.mockResolvedValue(false);
  h.sendEmail.mockResolvedValue({ messageId: 'm1' });
});

describe('the main send fills receiver fields', () => {
  it('fills the title and the body for the receiver', async () => {
    arrange();
    await run();
    expect(payloadSent().title).toBe('Hi Ada');
    expect(payloadSent().text).toBe('Dear Ada, welcome.');
  });

  it('fills the email subject the operator wrote', async () => {
    arrange();
    await run();
    expect(payloadSent().subject).toBe('Welcome Ada');
  });

  it('fills a subject that came with the rendered message', async () => {
    arrange({ emailSubject: null, variantPayload: { subject: 'About {{name}}' } });
    await run();
    expect(payloadSent().subject).toBe('About Ada');
  });

  it('asks for the filler once for the whole send, with every receiver and the saved sources', async () => {
    arrange();
    await run();
    expect(loadFiller).toHaveBeenCalledTimes(1);
    const [, opts] = loadFiller.mock.calls[0] as unknown as [
      unknown,
      { announcement: { mergeFields: object; spaceId: string }; channels: Array<{ id: string }> },
    ];
    expect(opts.announcement.mergeFields).toEqual({ name: { source: 'receiver_name' } });
    expect(opts.announcement.spaceId).toBe('sp-1');
    expect(opts.channels.map((c) => c.id)).toEqual(['ch-1']);
  });
});
