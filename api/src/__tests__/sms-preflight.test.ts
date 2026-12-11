/**
 * Tests for the SMS credit pre-flight gate in approveAndSend().
 * Verifies that sends with insufficient credits are blocked before any
 * jobs are queued.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockFindFirst, mockUpdate, mockInsert, addMock, selectMock } = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsert: vi.fn(),
  addMock: vi.fn().mockResolvedValue({ id: 'job-1' }),
  selectMock: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ n: 0 }]) })) })),
}));

// Mock drizzle-orm so eq/and/gte/count are no-ops (table schema objects are {})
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
  smsCreditAccounts: {},
  getSystemSetting: vi.fn().mockResolvedValue('7'),
}));

vi.mock('../services/send-credits.js', () => ({
  assertPayerCanCover: vi.fn(),
  creditsEnforced: vi.fn().mockResolvedValue(false),
}));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: addMock },
}));

vi.mock('../repositories/announcements.js', () => ({
  getAnnouncement: vi.fn(),
  updateAnnouncementStatus: vi.fn().mockResolvedValue({}),
  upsertVariant: vi.fn().mockResolvedValue({}),
  getVariants: vi.fn().mockResolvedValue([{ platform: 'sms', payload: {} }]),
}));

vi.mock('../repositories/channels.js', () => ({
  getChannelsBySpace: vi.fn(),
}));

vi.mock('../repositories/delivery.js', () => ({
  initDeliveryRows: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/formatter.js', () => ({
  formatForPlatforms: vi.fn().mockResolvedValue([]),
}));

vi.mock('../lib/push-notify.js', () => ({
  sendPushToOrg: vi.fn().mockResolvedValue(undefined),
}));

import { approveAndSend } from '../services/announcement.js';
import { getAnnouncement } from '../repositories/announcements.js';
import { getChannelsBySpace } from '../repositories/channels.js';

vi.mock('../services/can-send.js', () => ({
  assertCanSend: vi.fn().mockResolvedValue(undefined),
  readOnlyMessage: vi.fn().mockResolvedValue(null),
  sendFailure: (err: unknown) => ({ body: { error: String(err) }, status: 400 }),
  READ_ONLY_MESSAGE: 'read only',
}));

// ─── Mock db passed to approveAndSend ────────────────────────────────────────

function makeMockDb() {
  return {
    query: {
      orgs: { findFirst: mockFindFirst },
      platformConnections: { findFirst: mockFindFirst },
      smsCreditAccounts: { findFirst: mockFindFirst },
      frequencyLog: { findFirst: mockFindFirst },
      partners: { findFirst: mockFindFirst },
      announcementAcks: { findFirst: mockFindFirst },
    },
    update: mockUpdate,
    insert: mockInsert,
    select: selectMock,
  } as never;
}

const baseAnnouncement = {
  id: 'ann-1',
  orgId: 'org-1',
  spaceId: 'sp-1',
  status: 'pending_approval',
  sendAt: null,
  requestAck: false,
  source: 'Hello',
  title: 'Test',
  trackLinks: false,
};

const baseOrg = {
  emergencyStopActive: false,
  freqWarnWeekly: null,
  freqBlockWeekly: null,
  plan: 'pro',
  trialEndsAt: null,
  stripeSubscriptionStatus: 'active',
};

const smsChannel = {
  id: 'ch-sms',
  platform: 'sms',
  env: 'live',
  partnerId: null,
  platformConnectionId: 'pc-sms',
  externalId: '+447700900001',
};

const creditsConn = { meta: {} };
const byokConn = { meta: { accountSid: 'ACcustomer', fromNumber: '+15550001' } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAnnouncement).mockResolvedValue(baseAnnouncement as never);
  mockUpdate.mockReturnValue({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) });
  mockInsert.mockReturnValue({ values: vi.fn(() => ({ onConflictDoNothing: vi.fn().mockResolvedValue([]) })) });
  addMock.mockResolvedValue({ id: 'job-1' });
});

describe('approveAndSend — SMS credit pre-flight gate', () => {
  it('blocks send when credit balance is zero and there is one SMS credits-path channel', async () => {
    vi.mocked(getChannelsBySpace).mockResolvedValue([smsChannel] as never);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve(baseOrg); // org
      if (call === 2) return Promise.resolve(creditsConn); // platformConnection
      if (call === 3) return Promise.resolve({ balance: 0 }); // smsCreditAccounts
      return Promise.resolve(null);
    });

    await expect(approveAndSend(makeMockDb(), 'ann-1', 'org-1', 'user-1')).rejects.toThrow('Insufficient SMS credits');

    expect(addMock).not.toHaveBeenCalled();
  });

  it('blocks when balance is less than the number of credits-path SMS channels', async () => {
    const ch2 = { ...smsChannel, id: 'ch-sms-2', externalId: '+447700900002' };
    vi.mocked(getChannelsBySpace).mockResolvedValue([smsChannel, ch2] as never);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve(baseOrg);
      if (call === 2) return Promise.resolve(creditsConn); // conn for ch-sms
      if (call === 3) return Promise.resolve(creditsConn); // conn for ch-sms-2
      if (call === 4) return Promise.resolve({ balance: 1 }); // need 2, have 1
      return Promise.resolve(null);
    });

    await expect(approveAndSend(makeMockDb(), 'ann-1', 'org-1', 'user-1')).rejects.toThrow('Insufficient SMS credits');

    expect(addMock).not.toHaveBeenCalled();
  });

  it('allows send when balance equals the number of credits-path SMS channels', async () => {
    vi.mocked(getChannelsBySpace).mockResolvedValue([smsChannel] as never);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve(baseOrg);
      if (call === 2) return Promise.resolve(creditsConn); // platformConnection
      if (call === 3) return Promise.resolve({ balance: 1 }); // exactly 1 credit needed
      return Promise.resolve(null);
    });

    await expect(approveAndSend(makeMockDb(), 'ann-1', 'org-1', 'user-1')).resolves.not.toThrow();

    expect(addMock).toHaveBeenCalled();
  });

  it('skips credit check for BYOK SMS channels (accountSid present)', async () => {
    vi.mocked(getChannelsBySpace).mockResolvedValue([smsChannel] as never);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve(baseOrg);
      if (call === 2) return Promise.resolve(byokConn); // BYOK → creditsNeeded stays 0
      return Promise.resolve(null);
    });

    await expect(approveAndSend(makeMockDb(), 'ann-1', 'org-1', 'user-1')).resolves.not.toThrow();

    expect(addMock).toHaveBeenCalled();
  });

  it('skips credit check when there are no SMS channels', async () => {
    const slackChannel = {
      id: 'ch-slack',
      platform: 'slack',
      env: 'live',
      partnerId: null,
      platformConnectionId: 'pc-slack',
      externalId: 'CSLACK',
    };
    vi.mocked(getChannelsBySpace).mockResolvedValue([slackChannel] as never);
    mockFindFirst.mockResolvedValue(baseOrg);

    await expect(approveAndSend(makeMockDb(), 'ann-1', 'org-1', 'user-1')).resolves.not.toThrow();

    expect(addMock).toHaveBeenCalled();
  });

  it('error message names the credit count and current balance', async () => {
    vi.mocked(getChannelsBySpace).mockResolvedValue([smsChannel] as never);
    let call = 0;
    mockFindFirst.mockImplementation(() => {
      call++;
      if (call === 1) return Promise.resolve(baseOrg);
      if (call === 2) return Promise.resolve(creditsConn);
      if (call === 3) return Promise.resolve({ balance: 0 });
      return Promise.resolve(null);
    });

    await expect(approveAndSend(makeMockDb(), 'ann-1', 'org-1', 'user-1')).rejects.toThrow(/1 credit.*balance is 0/);
  });
});
