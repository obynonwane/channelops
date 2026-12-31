/** A Discord send through channel-dispatch carries the recipient's confirmation token, and only when confirmation was asked for. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { loadFiller } = vi.hoisted(() => ({
  loadFiller: vi.fn(async () => (text: string) => text.replace(/\{\{name\}\}/g, 'Ada')),
}));
vi.mock('../lib/fill-context.js', () => ({ loadFiller }));

const { mockFindFirst, mockUpdate, mockInsert, linkFind, sendMattermost, sendEmail, sendDiscord, ackTokenFor } =
  vi.hoisted(() => ({
    mockFindFirst: vi.fn(),
    mockUpdate: vi.fn(),
    mockInsert: vi.fn(),
    linkFind: vi.fn(),
    sendMattermost: vi.fn(),
    sendEmail: vi.fn(),
    sendDiscord: vi.fn(),
    ackTokenFor: vi.fn(),
  }));
vi.mock('../senders/discord.js', () => ({ sendDiscordMessage: sendDiscord }));
vi.mock('../lib/ack-token.js', () => ({ ackTokenFor, ackStateFor: vi.fn() }));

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
        blockList: { findFirst: vi.fn().mockResolvedValue(undefined) },
        announcements: { findFirst: mockFindFirst },
        orgs: { findFirst: mockFindFirst },
        channels: { findFirst: mockFindFirst },
        channelHealth: { findFirst: mockFindFirst },
        variants: { findFirst: mockFindFirst },
        platformConnections: { findFirst: mockFindFirst },
        partners: { findFirst: mockFindFirst },
        linkClicks: { findFirst: linkFind },
        spaces: { findFirst: vi.fn().mockResolvedValue(null) },
        orgEmailDomains: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
      },
      update: mockUpdate,
      insert: mockInsert,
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

const base = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: 'sp-1',
  createdBy: 'u-1',
  sendAt: null,
  status: 'sent',
  attachmentUrls: [],
  mergeFields: {},
};
const org = { name: 'T', displayName: 'T', logoUrl: null, emailFromName: null, emergencyStopActive: false };
const channel = {
  id: 'ch-1',
  name: 'Ada channel',
  platformConnectionId: 'pc-1',
  platform: 'discord',
  env: 'live',
  externalId: 'c1',
  partnerId: 'p-1',
};
const connection = { id: 'pc-1', status: 'active', meta: { token: 'tok' } };

function arrange(announcement: object, over: { channel?: object; variant?: object; connection?: object } = {}) {
  const variant = {
    announcementId: 'ann-1',
    platform: 'discord',
    payload: { title: 'Hi {{name}}', text: 'Dear {{name}}, welcome.' },
    ...over.variant,
  };
  const rows = [announcement, org, { ...channel, ...over.channel }, null, variant, over.connection ?? connection];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
}

const job = { announcementId: 'ann-1', channelId: 'ch-1', env: 'live', manual: true };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  mockUpdate.mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  linkFind.mockResolvedValue(undefined);
  sendMattermost.mockResolvedValue({ messageId: 'm1' });
  sendEmail.mockResolvedValue({ messageId: 'm2' });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  mockUpdate.mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  linkFind.mockResolvedValue(undefined);
  sendDiscord.mockResolvedValue({ messageId: 'm1' });
});

describe('channel-dispatch on Discord', () => {
  it('passes the confirmation token and asks for the confirmation reaction when confirmation was asked for', async () => {
    ackTokenFor.mockResolvedValue('tok123');
    arrange({ ...base });
    await processChannelDispatch(job);
    expect(sendDiscord.mock.calls[0]![2]).toMatchObject({ requestAck: true, confirmToken: 'tok123' });
  });

  it('passes no token and no reaction request when confirmation was not asked for', async () => {
    ackTokenFor.mockResolvedValue(null);
    arrange({ ...base });
    await processChannelDispatch(job);
    expect(sendDiscord.mock.calls[0]![2]).toMatchObject({ requestAck: false, confirmToken: null });
  });
});
