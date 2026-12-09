/** A delivery that cannot be sent must end failed with a reason, never stay pending with no Retry button. */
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
  smsCreditAccounts: {},
  smsCreditTransactions: {},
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
const channel = { id: 'ch-1', platformConnectionId: 'pc-1', platform: 'mattermost', env: 'live', externalId: 'c1' };
const variant = { announcementId: 'ann-1', platform: 'mattermost', payload: { title: 'Hello', text: 'World' } };
const deliverySet = vi.fn();

function arrange(connection: unknown) {
  const rows = [announcement, org, channel, null, variant, connection];
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(rows[i++] ?? null));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  deliverySet.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  mockUpdate.mockReturnValue({ set: deliverySet });
});

describe('channel-dispatch with nothing to send with', () => {
  it('marks the delivery failed when the connection is gone', async () => {
    arrange(null);
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', error: expect.any(String) }));
  });

  it('marks the delivery failed when the connection has no stored credential', async () => {
    arrange({ id: 'pc-1', status: 'active', meta: {} });
    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-1', env: 'live' });
    expect(deliverySet).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', error: expect.any(String) }));
  });
});
