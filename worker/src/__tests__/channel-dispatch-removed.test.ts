/** A channel the organisation removed is never sent to, and its delivery ends skipped with a reason. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFindFirst, mockUpdate } = vi.hoisted(() => ({ mockFindFirst: vi.fn(), mockUpdate: vi.fn() }));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: {
      announcements: { findFirst: mockFindFirst },
      orgs: { findFirst: mockFindFirst },
      channels: { findFirst: mockFindFirst },
      channelHealth: { findFirst: mockFindFirst },
      variants: { findFirst: mockFindFirst },
      platformConnections: { findFirst: mockFindFirst },
    },
    update: mockUpdate,
    select: () => ({ from: () => ({ where: async () => [{ cnt: 0 }] }) }),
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
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';

const announcement = { id: 'ann-1', orgId: 'org-1', status: 'approved', attachmentUrls: [] };
const org = { name: 'T', displayName: 'T', logoUrl: null, emailFromName: null, emergencyStopActive: false };
const removed = {
  id: 'ch-1',
  platformConnectionId: 'pc-1',
  platform: 'slack',
  env: 'live',
  externalId: 'C1',
  removedAt: new Date('2026-12-20T10:00:00Z'),
};
const deliverySet = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  deliverySet.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  mockUpdate.mockReturnValue({ set: deliverySet });
  const rows = [announcement, org, removed];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
});

describe('channel-dispatch for a removed channel', () => {
  it('marks the delivery skipped and reads nothing further', async () => {
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(deliverySet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'skipped', error: expect.stringContaining('removed') }),
    );
    expect(mockFindFirst).toHaveBeenCalledTimes(3);
  });
});
