/** A message to a shared channel always names the sending company; other channels send as before. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/fill-context.js', () => ({ loadFiller: async () => (text: string) => text }));

const { mockFindFirst, mockUpdate, mockInsert, linkFind, sendSlack } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  linkFind: vi.fn(),
  sendSlack: vi.fn(),
}));

vi.mock('../senders/slack.js', () => ({ sendSlackMessage: sendSlack }));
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

const announcement = { id: 'ann-1', orgId: 'org-1', status: 'sent', attachmentUrls: [] };
const orgWith = (displayName: string | null) => ({
  name: 'Polygon Technology',
  displayName,
  logoUrl: null,
  emailFromName: null,
  emergencyStopActive: false,
});
const channelWith = (isShared: boolean) => ({
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform: 'slack',
  env: 'live',
  externalId: 'C1',
  partnerId: null,
  isShared,
});
const variant = { announcementId: 'ann-1', platform: 'slack', payload: { title: 'New RPC', text: 'v2 is out' } };
const connection = { id: 'pc-1', status: 'active', meta: { token: 'tok' } };

function arrange(org: object, channel: object) {
  const rows = [announcement, org, channel, null, variant, connection];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
}

const job = { announcementId: 'ann-1', channelId: 'ch-1', env: 'live', manual: true };
const senderName = () => (sendSlack.mock.calls[0]![3] as { displayName: string | null }).displayName;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  mockUpdate.mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  linkFind.mockResolvedValue(undefined);
  sendSlack.mockResolvedValue({ messageId: 'm1' });
});

describe('sender name on shared channels', () => {
  it('uses the organisation name when a shared channel has no display name set', async () => {
    arrange(orgWith(null), channelWith(true));
    await processChannelDispatch(job);
    expect(senderName()).toBe('Polygon Technology');
  });

  it('keeps the display name when one is set', async () => {
    arrange(orgWith('Polygon Labs'), channelWith(true));
    await processChannelDispatch(job);
    expect(senderName()).toBe('Polygon Labs');
  });

  it('does not add a name to a channel that is not shared', async () => {
    arrange(orgWith(null), channelWith(false));
    await processChannelDispatch(job);
    expect(senderName()).toBeNull();
  });
});
