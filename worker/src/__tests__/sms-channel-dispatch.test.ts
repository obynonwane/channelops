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
      announcements:              { findFirst: mockFindFirst },
      orgs:                       { findFirst: mockFindFirst },
      channels:                   { findFirst: mockFindFirst },
      channelHealth:              { findFirst: mockFindFirst },
      variants:                   { findFirst: mockFindFirst },
      platformConnections:        { findFirst: mockFindFirst },
      partners:                   { findFirst: mockFindFirst },
      announcementLangVariants:   { findFirst: mockFindFirst },
      spaces:                     { findFirst: mockFindFirst },
      users:                      { findFirst: mockFindFirst },
      brandedReachSubscriptions:  { findFirst: mockFindFirst },
      blockList:                  { findFirst: mockFindFirst },
      smsNumbers:                 { findFirst: mockFindFirst },
      smsCreditAccounts:          { findFirst: mockFindFirst },
      partnerFieldDefinitions:    { findMany: vi.fn().mockResolvedValue([]) },
      partnerCustomFields:        { findMany: vi.fn().mockResolvedValue([]) },
    },
    update: mockUpdate,
    insert: mockInsert,
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ cnt: 0 }]) })) })),
    transaction: mockTx,
  })),
  announcements:             {},
  orgs:                      {},
  channels:                  {},
  channelHealth:             {},
  variants:                  {},
  platformConnections:       {},
  partners:                  {},
  announcementLangVariants:  {},
  spaces:                    {},
  users:                     {},
  brandedReachSubscriptions: {},
  blockList:                 {},
  smsNumbers:                {},
  smsCreditAccounts:         {},
  smsCreditTransactions:     {},
  deliveryLog:               {},
  frequencyLog:              {},
  whatsappSessions:          {},
  whatsappTemplates:         {},
  partnerFieldDefinitions:   {},
  partnerCustomFields:       {},
  decryptSecret: vi.fn((s: string) => s),
}));

vi.mock('../senders/sms.js', () => ({
  sendSmsMessage: vi.fn().mockResolvedValue({ messageId: 'SM_byok_msg' }),
}));

import { processChannelDispatch } from '../processors/channel-dispatch.js';
import { sendSmsMessage } from '../senders/sms.js';

// ─── Baseline fixtures ────────────────────────────────────────────────────────

const baseAnnouncement = { id: 'ann-1', orgId: 'org-1', spaceId: null, createdBy: null, sendAt: null, status: 'approved', attachmentUrls: [] };
const baseOrg = { name: 'TestOrg', displayName: 'Test Org', logoUrl: null, emailFromName: null, emailDomain: null, emailDomainVerified: false, emergencyStopActive: false };
const smsChannel = { id: 'ch-sms', platformConnectionId: 'pc-1', platform: 'sms', env: 'live', externalId: '+447700900001', partnerId: null };
const baseVariant = { announcementId: 'ann-1', platform: 'sms', payload: { title: 'Hello', text: 'World' } };

function setupSequentialFindFirst(values: (unknown | null)[]) {
  let i = 0;
  mockFindFirst.mockImplementation(() => Promise.resolve(values[i++] ?? null));
}

/**
 * Default query sequence for reaching the SMS section.
 * space and user queries are conditional (null FK → skipped entirely):
 * 1 announcement, 2 org, 3 channel, 4 channelHealth (null=no circuit), 5 variant,
 * 6 platformConnection, 7 partner (null, because channel.partnerId is null),
 * 8 brandedReachSubscriptions (null), 9 blockList (null=not suppressed)
 * Then SMS-specific queries follow.
 */
function setupBaseSequence(conn: Record<string, unknown>, ...smsSpecific: (unknown | null)[]) {
  setupSequentialFindFirst([
    baseAnnouncement,  // 1 announcement
    baseOrg,           // 2 org
    smsChannel,        // 3 channel
    null,              // 4 channelHealth (no circuit breaker)
    baseVariant,       // 5 variant
    conn,              // 6 platformConnection
    // partner skipped: channel.partnerId is null (no db call)
    // space   skipped: announcement.spaceId is null (no db call)
    // user    skipped: announcement.createdBy is null (no db call)
    null,              // 7 brandedReachSubscriptions
    null,              // 8 blockList (not suppressed)
    ...smsSpecific,
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  vi.stubEnv('TWILIO_ACCOUNT_SID', 'ACplatform');
  vi.stubEnv('TWILIO_AUTH_TOKEN', 'tokenplatform');

  mockUpdate.mockReturnValue({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) });
  mockInsert.mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
  mockTx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
    const tx = {
      update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
    };
    await fn(tx);
  });
});

// ─── Credits path ─────────────────────────────────────────────────────────────

describe('channel-dispatch — SMS credits path', () => {
  const creditsConn = { id: 'pc-1', meta: {}, platformConnectionId: 'pc-1' };

  it('throws when no active SMS number is provisioned', async () => {
    setupBaseSequence(creditsConn,
      null,               // 12 smsNumbers.findFirst → no active number
    );

    await expect(
      processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-sms', env: 'live' })
    ).rejects.toThrow('No active SMS number');
  });

  it('throws when SMS credit balance is zero', async () => {
    const activeNumber = { id: 'num-1', orgId: 'org-1', phoneNumber: '+14155550100', status: 'active', expiresAt: new Date('2027-01-01') };
    const zeroCreditAcct = { orgId: 'org-1', balance: 0 };

    setupBaseSequence(creditsConn,
      activeNumber,       // 12 smsNumbers.findFirst
      zeroCreditAcct,     // 13 smsCreditAccounts.findFirst
    );

    await expect(
      processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-sms', env: 'live' })
    ).rejects.toThrow('Insufficient SMS credits');
  });

  it('sends via platform Twilio and deducts one credit on success', async () => {
    const activeNumber = { id: 'num-1', orgId: 'org-1', phoneNumber: '+14155550100', status: 'active', expiresAt: new Date('2027-01-01') };
    const creditAcct = { orgId: 'org-1', balance: 50 };

    setupBaseSequence(creditsConn,
      activeNumber,       // 12 smsNumbers.findFirst
      creditAcct,         // 13 smsCreditAccounts.findFirst
    );

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ sid: 'SMcredits' }),
    });
    vi.stubGlobal('fetch', mockFetch);

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-sms', env: 'live' });

    // Twilio Messages.json was called (not BYOK sendSmsMessage)
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('Messages.json'),
      expect.objectContaining({ method: 'POST' })
    );
    // Transaction ran to deduct credit
    expect(mockTx).toHaveBeenCalled();
    // BYOK sender was NOT used
    expect(sendSmsMessage).not.toHaveBeenCalled();
  });
});

// ─── BYOK path ────────────────────────────────────────────────────────────────

describe('channel-dispatch — SMS BYOK path', () => {
  it('uses sendSmsMessage with customer creds, skips credit deduction', async () => {
    const byokConn = { id: 'pc-2', meta: { token: 'ACcustomer:tokencustomer', accountSid: 'ACcustomer', fromNumber: '+15005550006' } };

    setupBaseSequence(byokConn);
    // No smsNumbers or smsCreditAccounts queries expected for BYOK

    await processChannelDispatch({ announcementId: 'ann-1', channelId: 'ch-sms', env: 'live' });

    expect(sendSmsMessage).toHaveBeenCalledOnce();
    // Transaction (credit deduction) was NOT called
    expect(mockTx).not.toHaveBeenCalled();
  });
});
