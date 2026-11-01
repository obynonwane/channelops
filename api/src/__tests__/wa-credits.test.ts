import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockSelect, mockInsert, mockUpdate } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn(() => ({})),
  and: vi.fn((...args: unknown[]) => args),
}));

vi.mock('../db/index.js', () => ({
  waCreditAccounts:    {},
  waCreditTransactions: {},
  waCountryRates:      {},
}));

const mockQuery = {
  waCreditAccounts: { findFirst: vi.fn() },
  waCountryRates:   { findFirst: vi.fn() },
};

const mockTx = {
  select:  vi.fn(),
  update:  vi.fn(),
  insert:  vi.fn(),
};

const mockDb = {
  query:   mockQuery,
  select:  mockSelect,
  insert:  mockInsert,
  update:  mockUpdate,
  transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<void>) => fn(mockTx)),
};

import { phoneToCountryCode, estimateWaCost, checkWaCredits } from '../services/wa-credits.js';

beforeEach(() => {
  vi.clearAllMocks();

  // Default: waCountryRates returns 4 credits for any lookup
  mockQuery.waCountryRates.findFirst.mockResolvedValue({ credits: 4 });

  // Default: sufficient balance
  mockQuery.waCreditAccounts.findFirst.mockResolvedValue({ balance: 1000 });
});

// ─── phoneToCountryCode ───────────────────────────────────────────────────────

describe('phoneToCountryCode', () => {
  it('maps +1 US number to US', () => {
    expect(phoneToCountryCode('+14155550100')).toBe('US');
  });

  it('maps +44 UK number to GB', () => {
    expect(phoneToCountryCode('+447911123456')).toBe('GB');
  });

  it('maps +91 India number to IN', () => {
    expect(phoneToCountryCode('+919876543210')).toBe('IN');
  });

  it('returns XX for unrecognised prefix', () => {
    expect(phoneToCountryCode('+999000000')).toBe('XX');
  });

  it('handles number without leading + by prepending it', () => {
    expect(phoneToCountryCode('14155550100')).toBe('US');
  });
});

// ─── estimateWaCost ───────────────────────────────────────────────────────────

describe('estimateWaCost', () => {
  it('returns 0 for empty channel list', async () => {
    const cost = await estimateWaCost(mockDb as never, [], 'marketing');
    expect(cost).toBe(0);
  });

  it('sums credits across channels', async () => {
    mockQuery.waCountryRates.findFirst.mockResolvedValue({ credits: 3 });
    const channels = [
      { externalId: '+14155550100' },  // US
      { externalId: '+447911123456' }, // GB
    ];
    const cost = await estimateWaCost(mockDb as never, channels, 'marketing');
    expect(cost).toBe(6); // 3 + 3
  });

  it('uses XX fallback for null externalId', async () => {
    mockQuery.waCountryRates.findFirst.mockResolvedValue({ credits: 4 });
    const cost = await estimateWaCost(mockDb as never, [{ externalId: null }], 'marketing');
    expect(cost).toBe(4);
  });
});

// ─── checkWaCredits ───────────────────────────────────────────────────────────

describe('checkWaCredits', () => {
  it('does not throw when balance is sufficient', async () => {
    mockQuery.waCountryRates.findFirst.mockResolvedValue({ credits: 4 });
    mockQuery.waCreditAccounts.findFirst.mockResolvedValue({ balance: 100 });
    const channels = [{ externalId: '+14155550100' }]; // 4 credits
    await expect(checkWaCredits(mockDb as never, 'org-1', channels, 'marketing')).resolves.toBeUndefined();
  });

  it('throws when balance is insufficient', async () => {
    mockQuery.waCountryRates.findFirst.mockResolvedValue({ credits: 10 });
    mockQuery.waCreditAccounts.findFirst.mockResolvedValue({ balance: 5 });
    const channels = [{ externalId: '+14155550100' }]; // 10 credits needed
    await expect(checkWaCredits(mockDb as never, 'org-1', channels, 'marketing'))
      .rejects.toThrow(/Insufficient WhatsApp credits/);
  });

  it('throws when account does not exist (balance is 0)', async () => {
    mockQuery.waCountryRates.findFirst.mockResolvedValue({ credits: 4 });
    mockQuery.waCreditAccounts.findFirst.mockResolvedValue(undefined);
    const channels = [{ externalId: '+14155550100' }];
    await expect(checkWaCredits(mockDb as never, 'org-1', channels, 'marketing'))
      .rejects.toThrow(/Insufficient WhatsApp credits/);
  });

  it('resolves immediately for empty channel list', async () => {
    await expect(checkWaCredits(mockDb as never, 'org-1', [], 'marketing')).resolves.toBeUndefined();
  });
});
