/** A retried send (channel-dispatch) rewrites links like the first send does when the announcement tracks links. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const { mockFindFirst, mockUpdate, mockInsert, linkFind, sendMattermost } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  linkFind: vi.fn(),
  sendMattermost: vi.fn(),
}));

vi.mock('../senders/mattermost.js', () => ({ sendMattermostMessage: sendMattermost }));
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
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';

const base = { id: 'ann-1', orgId: 'org-1', status: 'sent', attachmentUrls: [] };
const org = { name: 'T', displayName: 'T', logoUrl: null, emailFromName: null, emergencyStopActive: false };
const channel = {
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform: 'mattermost',
  env: 'live',
  externalId: 'c1',
  partnerId: 'p-1',
};
const variant = {
  announcementId: 'ann-1',
  platform: 'mattermost',
  payload: { title: 'Hello', text: 'Read https://example.com/a and https://example.com/b today.' },
};
const connection = { id: 'pc-1', status: 'active', meta: { token: 'tok', serverUrl: 'https://mm.example.com' } };
const inserted = vi.fn();
const linkRows = () =>
  inserted.mock.calls.map((c) => c[0] as { originalUrl?: string; channelId: string }).filter((r) => r.originalUrl);

function arrange(announcement: object) {
  const rows = [announcement, org, channel, null, variant, connection];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
}

const job = { announcementId: 'ann-1', channelId: 'ch-1', env: 'live', manual: true };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
  vi.stubEnv('APP_URL', '');
  mockUpdate.mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) });
  inserted.mockResolvedValue([]);
  mockInsert.mockReturnValue({ values: inserted });
  linkFind.mockResolvedValue(undefined);
  sendMattermost.mockResolvedValue({ messageId: 'm1' });
});

describe('channel-dispatch link tracking', () => {
  it('sends tracked short links and records each link once when the announcement tracks links', async () => {
    arrange({ ...base, trackLinks: true });
    await processChannelDispatch(job);
    const sent = sendMattermost.mock.calls[0]![1] as { text: string };
    expect(sent.text).not.toContain('https://example.com/a');
    expect(sent.text.match(/https:\/\/app\.example\.com\/c\/[\w-]+/g)).toHaveLength(2);
    const recorded = linkRows();
    expect(recorded.map((r) => r.originalUrl).sort()).toEqual(['https://example.com/a', 'https://example.com/b']);
    expect(recorded.every((r) => r.channelId === 'ch-1')).toBe(true);
  });

  it('reuses the short code the first send recorded', async () => {
    arrange({ ...base, trackLinks: true });
    linkFind.mockResolvedValue({ shortCode: 'abc123' });
    await processChannelDispatch(job);
    const sent = sendMattermost.mock.calls[0]![1] as { text: string };
    expect(sent.text).toBe('Read https://app.example.com/c/abc123 and https://app.example.com/c/abc123 today.');
    expect(linkRows()).toEqual([]);
  });

  it('tracks the link as written, before variables are filled in, like the first send', async () => {
    arrange({ ...base, trackLinks: true });
    mockFindFirst.mockReset();
    const rows = [
      { ...base, trackLinks: true },
      org,
      channel,
      null,
      { ...variant, payload: { title: 'Hello', text: 'Go https://x.example.com/?p={{partner_name}} now' } },
      connection,
    ];
    let i = 0;
    mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
    await processChannelDispatch(job);
    expect(linkRows().map((r) => r.originalUrl)).toEqual(['https://x.example.com/?p={{partner_name}}']);
  });

  it('records the partner on a new link', async () => {
    arrange({ ...base, trackLinks: true });
    await processChannelDispatch(job);
    const rows = inserted.mock.calls.map((c) => c[0] as { originalUrl?: string; partnerId?: string });
    expect(rows.filter((r) => r.originalUrl).every((r) => r.partnerId === 'p-1')).toBe(true);
  });

  it('leaves links alone when the announcement does not track links', async () => {
    arrange({ ...base, trackLinks: false });
    await processChannelDispatch(job);
    const sent = sendMattermost.mock.calls[0]![1] as { text: string };
    expect(sent.text).toBe(variant.payload.text);
    expect(linkRows()).toEqual([]);
  });
});
