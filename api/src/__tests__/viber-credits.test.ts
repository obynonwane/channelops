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
  viberCreditAccounts: {},
  viberCreditTransactions: {},
  viberCountryRates: {},
}));

const mockQuery = {
  viberCreditAccounts: { findFirst: vi.fn() },
  viberCountryRates: { findFirst: vi.fn() },
};

const mockDb = {
  query: mockQuery,
  select: mockSelect,
  insert: mockInsert,
  update: mockUpdate,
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

import { estimateViberCost } from '../services/viber-credits.js';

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
      { externalId: '+447911123456' }, // GB
      { externalId: '+380991234567' }, // UA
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
