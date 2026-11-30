/**
 * Route-level tests for /api/line-credits
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockSelect, mockInsert, mockUpdate, mockTransaction } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn(() => ({})),
  and: vi.fn((...args: unknown[]) => args),
  desc: vi.fn(() => ({})),
}));

vi.mock('../db/index.js', () => ({
  lineCreditAccounts: {},
  lineCreditTransactions: {},
  lineMonthlyUsage: {},
}));

vi.mock('../database.js', () => ({
  getDb: vi.fn(() => ({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
    transaction: mockTransaction,
    query: {
      lineMonthlyUsage: { findFirst: vi.fn().mockResolvedValue(undefined) },
    },
  })),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

vi.mock('../services/line-credits.js', () => ({
  getLineMonthlyUsage: vi.fn().mockResolvedValue(0),
  LINE_FREE_MONTHLY_QUOTA: 500,
  LINE_CREDIT_RATE: 2,
}));

import { lineCreditRoute } from '../routes/line-credits.js';

const app = new Hono().route('/api/line-credits', lineCreditRoute);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function selectReturning(rows: unknown[]) {
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        orderBy: vi.fn(() => ({
          limit: vi.fn(() => Promise.resolve(rows)),
        })),
        limit: vi.fn(() => Promise.resolve(rows)),
      })),
    })),
  };
}

function makeTx(existingBalance: number | null) {
  const tx: Record<string, unknown> = {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(() => Promise.resolve(existingBalance !== null ? [{ balance: existingBalance }] : [])),
        })),
      })),
    })),
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn(() => Promise.resolve()) })) })),
    insert: vi.fn(() => ({ values: vi.fn(() => Promise.resolve()) })),
  };
  return tx;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── GET /api/line-credits ────────────────────────────────────────────────────

describe('GET /api/line-credits', () => {
  it('returns zero balance and empty transactions when no account exists', async () => {
    mockSelect.mockReturnValueOnce(selectReturning([])); // no account

    const res = await app.request('/api/line-credits');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.balance).toBe(0);
    expect(body.transactions).toEqual([]);
    expect(body.monthlyQuota).toBe(500);
    expect(body.creditRate).toBe(2);
  });

  it('returns balance and transactions when account exists', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ balance: 1500 }])) // account
      .mockReturnValueOnce(
        selectReturning([
          {
            id: 'txn-1',
            type: 'purchase',
            amount: 1500,
            balanceAfter: 1500,
            description: 'Purchased 1500 LINE credits (standard package)',
            referenceId: null,
            createdAt: '2026-11-01T00:00:00Z',
          },
        ]),
      ); // transactions

    const res = await app.request('/api/line-credits');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.balance).toBe(1500);
    expect((body.transactions as unknown[]).length).toBe(1);
    expect(body.monthlyUsed).toBe(0);
  });
});

// ─── POST /api/line-credits/purchase ─────────────────────────────────────────

describe('POST /api/line-credits/purchase', () => {
  it('creates new account and returns added credits when no account exists', async () => {
    const tx = makeTx(null); // no existing account
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => fn(tx));

    const res = await app.request('/api/line-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ block: 'standard' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { balance: number; added: number };
    expect(body.added).toBe(2000);
    expect(body.balance).toBe(2000);
    expect(tx.insert).toHaveBeenCalled(); // inserted new account
  });

  it('adds to existing balance', async () => {
    const tx = makeTx(1000); // existing balance
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => fn(tx));

    const res = await app.request('/api/line-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ block: 'starter' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { balance: number; added: number };
    expect(body.added).toBe(500);
    expect(body.balance).toBe(1500);
    expect(tx.update).toHaveBeenCalled(); // updated existing account
  });

  it('returns 400 for invalid block name', async () => {
    const res = await app.request('/api/line-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ block: 'enterprise' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 when block field is missing', async () => {
    const res = await app.request('/api/line-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it('returns correct amounts for each credit block', async () => {
    const blocks = [
      { block: 'starter', expected: 500 },
      { block: 'pro', expected: 5000 },
      { block: 'volume', expected: 15000 },
    ];

    for (const { block, expected } of blocks) {
      const tx = makeTx(null);
      mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => fn(tx));

      const res = await app.request('/api/line-credits/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ block }),
      });
      const body = (await res.json()) as { added: number };
      expect(body.added).toBe(expected);
    }
  });
});
