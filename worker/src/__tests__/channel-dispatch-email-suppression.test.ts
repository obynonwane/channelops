/** An email announcement is not sent to an address on the organisation's block list (it bounced, complained or unsubscribed). */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { loadFiller } = vi.hoisted(() => ({
  loadFiller: vi.fn(async () => (text: string) => text.replace(/\{\{name\}\}/g, 'Ada')),
}));
vi.mock('../lib/fill-context.js', () => ({ loadFiller }));

const {
  mockFindFirst,
  mockUpdate,
  mockInsert,
  linkFind,
  sendMattermost,
  sendEmail,
  spaceFind,
  domainFind,
  domainMany,
  blockFind,
} = vi.hoisted(() => ({
  spaceFind: vi.fn(),
  domainFind: vi.fn(),
  domainMany: vi.fn(),
  blockFind: vi.fn(),
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  linkFind: vi.fn(),
  sendMattermost: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock('../senders/mattermost.js', () => ({ sendMattermostMessage: sendMattermost }));
vi.mock('../senders/email.js', () => ({ sendEmailMessage: sendEmail }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: vi.fn(),
  creditsEnforced: vi.fn().mockResolvedValue(false),
}));
vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => {
    const db: Record<string, unknown> = {
      query: {
        announcements: { findFirst: mockFindFirst },
        orgs: { findFirst: mockFindFirst },
        channels: { findFirst: mockFindFirst },
        channelHealth: { findFirst: mockFindFirst },
        variants: { findFirst: mockFindFirst },
        platformConnections: { findFirst: mockFindFirst },
        partners: { findFirst: mockFindFirst },
        linkClicks: { findFirst: linkFind },
        spaces: { findFirst: spaceFind },
        orgEmailDomains: { findFirst: domainFind, findMany: domainMany },
        blockList: { findFirst: blockFind },
      },
      update: mockUpdate,
      insert: mockInsert,
      select: () => ({ from: () => ({ where: () => Promise.resolve([{ cnt: 0 }]) }) }),
      execute: vi.fn().mockResolvedValue([]),
      transaction: (fn: (tx: unknown) => unknown) => fn(db),
    };
    return db;
  }),
  decryptSecret: (s: string) => s,
  announcements: {},
  orgs: {},
  channels: {},
  channelHealth: {},
  variants: {},
  platformConnections: {},
  partners: {},
  announcementLangVariants: {},
  spaces: {},
  users: {},
  brandedReachSubscriptions: {},
  blockList: {},
  smsNumbers: {},
  deliveryLog: {},
  frequencyLog: {},
  whatsappSessions: {},
  whatsappTemplates: {},
  partnerFieldDefinitions: {},
  partnerCustomFields: {},
  linkClicks: {},
  orgEmailDomains: {},
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: 'sp-1',
  createdBy: 'u-1',
  sendAt: null,
  status: 'sent',
  attachmentUrls: [],
  mergeFields: {},
  emailSubject: null,
  emailDomainId: null as string | null,
};
const org = { name: 'T', displayName: 'T', logoUrl: null, emailFromName: null, emergencyStopActive: false };
const channel = {
  id: 'ch-1',
  name: 'Ada',
  platformConnectionId: 'pc-1',
  platform: 'email',
  env: 'live',
  externalId: 'a@b.example',
  partnerId: 'p-1',
};
const connection = {
  id: 'pc-1',
  status: 'active',
  meta: { fromEmail: 'conn@connection.example', fromName: 'Connection Name' },
};
const variant = { announcementId: 'ann-1', platform: 'email', payload: { title: 'Hi', text: 'Hello' } };
const domain = (over: object) => ({
  id: 'dom-1',
  domain: 'news.example',
  status: 'verified',
  isPrimary: false,
  fromAddress: null,
  fromName: null,
  ...over,
});

function arrange(over: { announcement?: object; space?: object | null; primary?: object | null; domains?: object[] }) {
  const rows = [{ ...announcement, ...over.announcement }, org, channel, null, variant, connection];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
  spaceFind.mockResolvedValue(over.space ?? null);
  domainFind.mockResolvedValue(over.primary ?? null);
  domainMany.mockResolvedValue(over.domains ?? []);
}

const sentFrom = () => ({ address: sendEmail.mock.calls[0]?.[0], name: sendEmail.mock.calls[0]?.[1] });
const job = { announcementId: 'ann-1', channelId: 'ch-1', env: 'live', manual: true };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  mockUpdate.mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  linkFind.mockResolvedValue(undefined);
  sendEmail.mockResolvedValue({ messageId: 'm2' });
});
describe('an email announcement and the block list', () => {
  it.each([['bounce'], ['complaint'], ['unsubscribe'], ['manual']])(
    'is not sent to an address blocked for %s, and is recorded as skipped',
    async (reason) => {
      arrange({});
      blockFind.mockResolvedValue({ id: 'b-1', reason });
      const set = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
      mockUpdate.mockReturnValue({ set });
      await processChannelDispatch(job);
      expect(sendEmail).not.toHaveBeenCalled();
      expect(set).toHaveBeenCalledWith({ status: 'skipped', error: `Suppressed: ${reason}` });
    },
  );

  it('is sent to an address that is not blocked', async () => {
    arrange({});
    blockFind.mockResolvedValue(undefined);
    await processChannelDispatch(job);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('finishes the announcement when the blocked address was the last delivery waiting', async () => {
    arrange({});
    blockFind.mockResolvedValue({ id: 'b-1', reason: 'bounce' });
    const set = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
    mockUpdate.mockReturnValue({ set });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(set).toHaveBeenCalledWith({ status: 'sent', updatedAt: expect.any(Date) });
  });
});
