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
  viberCreditAccounts:    {},
  viberCreditTransactions: {},
  viberCountryRates:      {},
}));

const mockQuery = {
  viberCreditAccounts: { findFirst: vi.fn() },
  viberCountryRates:   { findFirst: vi.fn() },
};

const mockDb = {
  query:   mockQuery,
  select:  mockSelect,
  insert:  mockInsert,
  update:  mockUpdate,
  transaction: vi.fn(),
};

// phoneToCountryCode is re-exported from viber-credits; mock wa-credits so it works in isolation
vi.mock('../services/wa-credits.js', () => ({
  phoneToCountryCode: (phone: string) => {
    if (phone.startsWith('+44') || phone.startsWith('44')) return 'GB';
    if (phone.startsWith('+380') || phone.startsWith('380')) return 'UA';
    if (phone.startsWith('+1') || phone.startsWith('1')) return 'US';
    return 'XX';
  },
}));

import { estimateViberCost, checkViberCredits } from '../services/viber-credits.js';

beforeEach(() => {
  vi.clearAllMocks();
  // Default: rate table returns 6 credits (promotional XX fallback)
  mockQuery.viberCountryRates.findFirst.mockResolvedValue({ credits: 6 });
  // Default: sufficient balance
  mockQuery.viberCreditAccounts.findFirst.mockResolvedValue({ balance: 1000 });
});

// ─── estimateViberCost ────────────────────────────────────────────────────────

describe('estimateViberCost', () => {
  it('returns 0 for empty channel list', async () => {
    const cost = await estimateViberCost(mockDb as never, [], 'promotional');
    expect(cost).toBe(0);
  });

  it('sums credits across channels', async () => {
    mockQuery.viberCountryRates.findFirst.mockResolvedValue({ credits: 5 });
    const channels = [
      { externalId: '+447911123456' },  // GB
      { externalId: '+380991234567' },  // UA
    ];
    const cost = await estimateViberCost(mockDb as never, channels, 'promotional');
    expect(cost).toBe(10); // 5 + 5
  });

  it('uses XX fallback for null externalId', async () => {
    mockQuery.viberCountryRates.findFirst.mockResolvedValue({ credits: 6 });
    const cost = await estimateViberCost(mockDb as never, [{ externalId: null }], 'promotional');
    expect(cost).toBe(6);
  });

  it('falls back to hardcoded 6 when rate table returns nothing', async () => {
    mockQuery.viberCountryRates.findFirst.mockResolvedValue(undefined);
    const cost = await estimateViberCost(mockDb as never, [{ externalId: null }], 'promotional');
    expect(cost).toBe(6);
  });
});

// ─── checkViberCredits ────────────────────────────────────────────────────────

describe('checkViberCredits', () => {
  it('resolves immediately for empty channel list', async () => {
    await expect(checkViberCredits(mockDb as never, 'org-1', [], 'promotional')).resolves.toBeUndefined();
  });

  it('does not throw when balance is sufficient', async () => {
    mockQuery.viberCountryRates.findFirst.mockResolvedValue({ credits: 6 });
    mockQuery.viberCreditAccounts.findFirst.mockResolvedValue({ balance: 100 });
    const channels = [{ externalId: '+447911123456' }]; // 6 credits
    await expect(checkViberCredits(mockDb as never, 'org-1', channels, 'promotional')).resolves.toBeUndefined();
  });

  it('throws when balance is insufficient', async () => {
    mockQuery.viberCountryRates.findFirst.mockResolvedValue({ credits: 8 });
    mockQuery.viberCreditAccounts.findFirst.mockResolvedValue({ balance: 3 });
    const channels = [{ externalId: '+447911123456' }]; // 8 credits needed
    await expect(checkViberCredits(mockDb as never, 'org-1', channels, 'promotional'))
      .rejects.toThrow(/Insufficient Viber credits/);
  });

  it('throws when account does not exist', async () => {
    mockQuery.viberCountryRates.findFirst.mockResolvedValue({ credits: 6 });
    mockQuery.viberCreditAccounts.findFirst.mockResolvedValue(undefined);
    const channels = [{ externalId: '+447911123456' }];
    await expect(checkViberCredits(mockDb as never, 'org-1', channels, 'promotional'))
      .rejects.toThrow(/Insufficient Viber credits/);
  });

  it('applies transactional rate (lower than promotional)', async () => {
    // Promotional rate would be 6, transactional is 4 — test that different categories use different rates
    mockQuery.viberCountryRates.findFirst.mockResolvedValueOnce({ credits: 4 }); // transactional rate
    mockQuery.viberCreditAccounts.findFirst.mockResolvedValue({ balance: 5 }); // enough for transactional (4) but not promotional (6)
    const channels = [{ externalId: '+447911123456' }];
    await expect(checkViberCredits(mockDb as never, 'org-1', channels, 'transactional')).resolves.toBeUndefined();
  });
});
