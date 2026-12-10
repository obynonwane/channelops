/**
 * The confirmation rows (one token per partner) exist before the send is queued, so a send that runs at once can put its
 * partner's token on the message.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFindFirst, mockUpdate, mockInsert, addMock, selectMock } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  addMock: vi.fn(),
  selectMock: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0 }]) })) })),
}));

vi.mock('drizzle-orm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('drizzle-orm')>()),
  eq: vi.fn(() => ({})),
  and: vi.fn((...args: unknown[]) => args),
  gte: vi.fn(() => ({})),
  count: vi.fn(() => ({})),
  ne: vi.fn(() => ({})),
  inArray: vi.fn(() => ({})),
  or: vi.fn(() => ({})),
  isNull: vi.fn(() => ({})),
  sql: Object.assign(
    vi.fn(() => ({})),
    { as: vi.fn() },
  ),
}));
vi.mock('../services/send-credits.js', () => ({
  assertPayerCanCover: vi.fn(),
  creditsEnforced: vi.fn().mockResolvedValue(false),
}));
vi.mock('../services/legacy-send-checks.js', () => ({ runLegacySendChecks: vi.fn(), recordLegacyEmailSends: vi.fn() }));
vi.mock('../db/index.js', () => ({
  orgs: {},
  frequencyLog: {},
  partners: {},
  spaces: {},
  users: {},
  approvalVotes: {},
  announcements: {},
  announcementAcks: {},
  platformConnections: {},
  getSystemSetting: vi.fn().mockResolvedValue('7'),
}));
vi.mock('../queues.js', () => ({ announcementQueue: { add: addMock } }));
vi.mock('../repositories/announcements.js', () => ({
  getAnnouncement: vi.fn(),
  updateAnnouncementStatus: vi.fn().mockResolvedValue({}),
  upsertVariant: vi.fn().mockResolvedValue({}),
  getVariants: vi.fn().mockResolvedValue([{ platform: 'telegram', payload: {} }]),
}));
vi.mock('../repositories/channels.js', () => ({ getChannelsBySpace: vi.fn() }));
vi.mock('../repositories/delivery.js', () => ({ initDeliveryRows: vi.fn().mockResolvedValue([]) }));
vi.mock('../services/formatter.js', () => ({ formatForPlatforms: vi.fn().mockResolvedValue([]) }));
vi.mock('../lib/push-notify.js', () => ({ sendPushToOrg: vi.fn().mockResolvedValue(undefined) }));

import { approveAndSend } from '../services/announcement.js';
import { getAnnouncement } from '../repositories/announcements.js';
import { getChannelsBySpace } from '../repositories/channels.js';

const db = {
  query: { orgs: { findFirst: mockFindFirst }, partners: { findFirst: mockFindFirst } },
  update: mockUpdate,
  insert: mockInsert,
  select: selectMock,
} as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAnnouncement).mockResolvedValue({
    id: 'ann-1',
    orgId: 'org-1',
    spaceId: 'sp-1',
    status: 'pending_approval',
    sendAt: null,
    requestAck: true,
    source: 'Hello',
    title: 'Test',
    trackLinks: false,
  } as never);
  vi.mocked(getChannelsBySpace).mockResolvedValue([
    {
      id: 'ch-tg',
      platform: 'telegram',
      env: 'live',
      partnerId: 'p-1',
      platformConnectionId: 'pc-1',
      externalId: '-100',
    },
  ] as never);
  mockFindFirst.mockResolvedValue({ emergencyStopActive: false, plan: 'pro', stripeSubscriptionStatus: 'active' });
  mockUpdate.mockReturnValue({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) });
  mockInsert.mockReturnValue({ values: vi.fn(() => ({ onConflictDoNothing: vi.fn().mockResolvedValue([]) })) });
  addMock.mockResolvedValue({ id: 'job-1' });
});

describe('approveAndSend with confirmation requested', () => {
  it('creates the confirmation rows before it queues the send', async () => {
    await approveAndSend(db, 'ann-1', 'org-1', 'user-1');

    expect(mockInsert).toHaveBeenCalled();
    expect(addMock).toHaveBeenCalled();
    expect(mockInsert.mock.invocationCallOrder[0]!).toBeLessThan(addMock.mock.invocationCallOrder[0]!);
  });
});
