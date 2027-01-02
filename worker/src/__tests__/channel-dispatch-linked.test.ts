import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFindFirst, mockUpdate, mockInsert, mockTx, handOff } = vi.hoisted(() => {
  const handOff = vi.fn();
  const mockFindFirst = vi.fn();
  const mockUpdate = vi.fn();
  const mockInsert = vi.fn();
  const mockTx = vi.fn();
  return { mockFindFirst, mockUpdate, mockInsert, mockTx, handOff };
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

vi.mock('../lib/whatsapp-linked/handoff.js', () => ({ handOffLinkedSend: handOff }));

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
  platform: 'whatsapp',
  env: 'live',
  externalId: 'c1',
  partnerId: null,
};
const variant = { announcementId: 'ann-1', platform: 'whatsapp', payload: { title: 'Hello', text: 'World' } };

const deliverySet = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  deliverySet.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  mockUpdate.mockReturnValue({ set: deliverySet });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  const rows = [
    announcement,
    org,
    channel,
    null,
    variant,
    { id: 'pc-1', status: 'active', meta: { method: 'linked' } },
  ];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
});

describe('channel-dispatch — linked WhatsApp number', () => {
  it('hands the message to the linked-phone process and leaves the delivery waiting', async () => {
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });

    expect(handOff).toHaveBeenCalledTimes(1);
    expect(handOff.mock.calls[0]![1]).toMatchObject({
      orgId: 'org-1',
      connectionId: 'pc-1',
      job: { announcementId: 'ann-1', channelId: 'ch-1', env: 'live', text: 'World' },
    });
    expect(deliverySet).not.toHaveBeenCalled();
  });

  it('does not treat a missing token as an unsendable channel', async () => {
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(deliverySet).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });
});
