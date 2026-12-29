/** A send through channel-dispatch fills each receiver's fields in the title, body and email subject, with one filler for the send. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { loadFiller } = vi.hoisted(() => ({
  loadFiller: vi.fn(async () => (text: string) => text.replace(/\{\{name\}\}/g, 'Ada')),
}));
vi.mock('../lib/fill-context.js', () => ({ loadFiller }));

const { mockFindFirst, mockUpdate, mockInsert, linkFind, sendMattermost, sendEmail } = vi.hoisted(() => ({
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
  platform: 'mattermost',
  env: 'live',
  externalId: 'c1',
  partnerId: 'p-1',
};
const connection = { id: 'pc-1', status: 'active', meta: { token: 'tok', serverUrl: 'https://mm.example.com' } };

function arrange(announcement: object, over: { channel?: object; variant?: object; connection?: object } = {}) {
  const variant = {
    announcementId: 'ann-1',
    platform: 'mattermost',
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

describe('channel-dispatch fills receiver fields', () => {
  it('fills the title and the body for the receiver', async () => {
    arrange({ ...base });
    await processChannelDispatch(job);
    const sent = sendMattermost.mock.calls[0]![1] as { title: string; text: string };
    expect(sent.title).toBe('Hi Ada');
    expect(sent.text).toBe('Dear Ada, welcome.');
  });

  it('asks for the filler once, for this channel, with the announcement’s saved sources', async () => {
    arrange({ ...base, mergeFields: { name: { source: 'receiver_name' } } });
    await processChannelDispatch(job);
    expect(loadFiller).toHaveBeenCalledTimes(1);
    const [, opts] = loadFiller.mock.calls[0] as unknown as [
      unknown,
      { announcement: { mergeFields: object; spaceId: string }; channels: Array<{ id: string }> },
    ];
    expect(opts.announcement.mergeFields).toEqual({ name: { source: 'receiver_name' } });
    expect(opts.announcement.spaceId).toBe('sp-1');
    expect(opts.channels.map((c) => c.id)).toEqual(['ch-1']);
  });

  it('fills the email subject the operator wrote', async () => {
    arrange(
      { ...base, emailSubject: 'Welcome {{name}}' },
      {
        channel: { platform: 'email', externalId: 'a@b.example' },
        variant: { platform: 'email' },
        connection: { id: 'pc-1', status: 'active', meta: { token: 't', fromEmail: 'from@x.example', fromName: 'X' } },
      },
    );
    await processChannelDispatch(job);
    const payload = sendEmail.mock.calls[0]![3] as { subject?: string; text: string };
    expect(payload.subject).toBe('Welcome Ada');
    expect(payload.text).toBe('Dear Ada, welcome.');
  });

  it('leaves the subject unset when the operator wrote none', async () => {
    arrange(
      { ...base, emailSubject: null },
      {
        channel: { platform: 'email', externalId: 'a@b.example' },
        variant: { platform: 'email' },
        connection: { id: 'pc-1', status: 'active', meta: { token: 't', fromEmail: 'from@x.example', fromName: 'X' } },
      },
    );
    await processChannelDispatch(job);
    expect(sendEmail.mock.calls[0]![3]).not.toHaveProperty('subject');
  });

  it('sends to an email connection that stores no token', async () => {
    arrange(
      { ...base, emailSubject: null },
      {
        channel: { platform: 'email', externalId: 'a@b.example' },
        variant: { platform: 'email' },
        connection: { id: 'pc-1', status: 'active', meta: { fromEmail: 'from@x.example', fromName: 'X' } },
      },
    );
    await processChannelDispatch(job);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('keeps the note the email sender gives on the delivery', async () => {
    const set = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
    mockUpdate.mockReturnValue({ set });
    sendEmail.mockResolvedValue({ messageId: 'm2', note: 'Sent, but 1 of 1 attachment did not arrive: a.pdf.' });
    arrange(
      { ...base, emailSubject: null },
      {
        channel: { platform: 'email', externalId: 'a@b.example' },
        variant: { platform: 'email' },
        connection: { id: 'pc-1', status: 'active', meta: { fromEmail: 'from@x.example', fromName: 'X' } },
      },
    );
    await processChannelDispatch(job);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'sent', error: 'Sent, but 1 of 1 attachment did not arrive: a.pdf.' }),
    );
  });
});
