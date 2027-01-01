import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFindFirst, mockUpdate, mockInsert, mockTx } = vi.hoisted(() => {
  const mockFindFirst = vi.fn();
  const mockUpdate = vi.fn();
  const mockInsert = vi.fn();
  const mockTx = vi.fn();
  return { mockFindFirst, mockUpdate, mockInsert, mockTx };
});

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: {
      announcements: { findFirst: mockFindFirst },
      orgs: { findFirst: mockFindFirst },
      channels: { findFirst: mockFindFirst },
      channelHealth: { findFirst: mockFindFirst },
      variants: { findFirst: mockFindFirst },
      platformConnections: { findFirst: mockFindFirst },
      partners: { findFirst: mockFindFirst },
      announcementLangVariants: { findFirst: mockFindFirst },
      spaces: { findFirst: mockFindFirst },
      users: { findFirst: mockFindFirst },
      brandedReachSubscriptions: { findFirst: mockFindFirst },
      blockList: { findFirst: mockFindFirst },
      smsNumbers: { findFirst: mockFindFirst },
      partnerFieldDefinitions: { findMany: vi.fn().mockResolvedValue([]) },
      partnerCustomFields: { findMany: vi.fn().mockResolvedValue([]) },
    },
    update: mockUpdate,
    insert: mockInsert,
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ cnt: 0 }]) })) })),
    transaction: mockTx,
  })),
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
  decryptSecret: vi.fn((s: string) => s),
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const announcement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: null,
  createdBy: null,
  sendAt: null,
  status: 'approved',
  attachmentUrls: [],
};
const org = {
  name: 'TestOrg',
  displayName: 'Test Org',
  logoUrl: null,
  emailFromName: null,
  emergencyStopActive: false,
};
const channel = {
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform: 'mattermost',
  env: 'live',
  externalId: 'c1',
  partnerId: null,
};
const variant = { announcementId: 'ann-1', platform: 'mattermost', payload: { title: 'Hello', text: 'World' } };

const deliverySet = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  deliverySet.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  mockUpdate.mockReturnValue({ set: deliverySet });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  const rows = [announcement, org, channel, null, variant, { id: 'pc-1', status: 'disconnected', meta: {} }];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
});

describe('channel-dispatch — disconnected connection', () => {
  it('skips the channel with a plain reason and finishes the announcement', async () => {
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(deliverySet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'skipped', error: expect.stringContaining('disconnected') }),
    );
    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent' }));
  });
  it('skips a channel its own health record says is disconnected, as Telegram groups are', async () => {
    const rows = [
      announcement,
      org,
      { ...channel, platform: 'telegram' },
      { status: 'disconnected', circuitOpen: false },
    ];
    let n = 0;
    mockFindFirst.mockImplementation(() => Promise.resolve(rows[n++] ?? null));

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(deliverySet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'skipped', error: expect.stringContaining('disconnected') }),
    );
    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'sent' }));
  });
});
