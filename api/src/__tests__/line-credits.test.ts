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
  lineCreditAccounts: {},
  lineCreditTransactions: {},
  lineMonthlyUsage: {},
  getSystemSetting: vi.fn().mockImplementation((key: string) => {
    if (key === 'line_credit_rate') return Promise.resolve('2');
    return Promise.resolve('500');
  }),
}));

const mockQuery = {
  lineCreditAccounts: { findFirst: vi.fn() },
  lineMonthlyUsage: { findFirst: vi.fn() },
};

const mockTx = {
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  query: { lineMonthlyUsage: { findFirst: vi.fn() }, lineCreditAccounts: { findFirst: vi.fn() } },
};

const mockDb = {
  query: mockQuery,
  select: mockSelect,
  insert: mockInsert,
  update: mockUpdate,
  transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<void>) => fn(mockTx)),
};

import { LINE_FREE_MONTHLY_QUOTA, LINE_CREDIT_RATE, getLineMonthlyUsage } from '../services/line-credits.js';

beforeEach(() => {
  vi.clearAllMocks();

  // Default: no usage this month
  mockQuery.lineMonthlyUsage.findFirst.mockResolvedValue(undefined);
  mockTx.query.lineMonthlyUsage.findFirst.mockResolvedValue(undefined);

  // Default: sufficient balance
  mockQuery.lineCreditAccounts.findFirst.mockResolvedValue({ balance: 10000 });
  mockTx.query.lineCreditAccounts.findFirst.mockResolvedValue({ balance: 10000 });

  // Default: mockTx.select chains
  mockTx.select.mockReturnValue({
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(() => Promise.resolve([{ balance: 10000 }])),
      })),
    })),
  });

  mockTx.update.mockReturnValue({
    set: vi.fn(() => ({
      where: vi.fn(() => Promise.resolve()),
    })),
  });

  mockTx.insert.mockReturnValue({
    values: vi.fn(() => Promise.resolve()),
  });
});

// ─── getLineMonthlyUsage ──────────────────────────────────────────────────────

describe('getLineMonthlyUsage', () => {
  it('returns 0 when no usage row exists', async () => {
    mockQuery.lineMonthlyUsage.findFirst.mockResolvedValue(undefined);
    const usage = await getLineMonthlyUsage(mockDb as never, 'org-1');
    expect(usage).toBe(0);
  });

  it('returns the messagesSent count when a row exists', async () => {
    mockQuery.lineMonthlyUsage.findFirst.mockResolvedValue({ messagesSent: 123 });
    const usage = await getLineMonthlyUsage(mockDb as never, 'org-1');
    expect(usage).toBe(123);
  });
});

// ─── constants ────────────────────────────────────────────────────────────────

describe('constants', () => {
  it('free quota is 500', () => {
    expect(LINE_FREE_MONTHLY_QUOTA).toBe(500);
  });

  it('credit rate is 2 per message', () => {
    expect(LINE_CREDIT_RATE).toBe(2);
  });
});
