/**
 * Route-level tests for /api/whatsapp-credits
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockSelect, mockInsert, mockUpdate, mockTransaction, mockQuery, mockClassify, mockEstimate } = vi.hoisted(
  () => ({
    mockSelect: vi.fn(),
    mockInsert: vi.fn(),
    mockUpdate: vi.fn(),
    mockTransaction: vi.fn(),
    mockQuery: { variants: { findFirst: vi.fn() } },
    mockClassify: vi.fn(),
    mockEstimate: vi.fn(),
  }),
);

vi.mock('drizzle-orm', () => ({
  eq: vi.fn(() => ({})),
  and: vi.fn((...args: unknown[]) => args),
  desc: vi.fn(() => ({})),
}));

vi.mock('../db/index.js', () => ({
  waCreditAccounts: {},
  waCreditTransactions: {},
  variants: {},
  channels: {},
  planConfigs: { plan: 'plan', whatsappCreditMonthly: 'whatsapp_credits_monthly' },
}));

vi.mock('../database.js', () => ({
  getDb: vi.fn(() => ({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
    transaction: mockTransaction,
    query: mockQuery,
  })),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

vi.mock('../services/wa-classifier.js', () => ({
  classifyWaMessage: mockClassify,
}));

vi.mock('../services/wa-credits.js', () => ({
  estimateWaCost: mockEstimate,
}));

import { waCreditRoute } from '../routes/whatsapp-credits.js';

const app = new Hono().route('/api/whatsapp-credits', waCreditRoute);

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
  return {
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
}

beforeEach(() => {
  vi.clearAllMocks();
  mockClassify.mockResolvedValue({ category: 'marketing', confidence: 'high', reason: 'Test.' });
  mockEstimate.mockResolvedValue(12);
});

// ─── GET /api/whatsapp-credits ───────────────────────────────────────────────────

describe('GET /api/whatsapp-credits', () => {
  it('returns zero balance and empty transactions when no account exists', async () => {
    mockSelect.mockReturnValueOnce(selectReturning([])); // no account

    const res = await app.request('/api/whatsapp-credits');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.balance).toBe(0);
    expect(body.transactions).toEqual([]);
  });

  it('returns balance and transactions when account exists', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ balance: 3000 }])) // account
      .mockReturnValueOnce(
        selectReturning([
          {
            id: 't-1',
            type: 'purchase',
            amount: 3000,
            balanceAfter: 3000,
            description: 'Purchased 3000 WhatsApp credits (pro package)',
            referenceId: null,
            createdAt: '2026-11-01T00:00:00Z',
          },
        ]),
      );

    const res = await app.request('/api/whatsapp-credits');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.balance).toBe(3000);
    expect((body.transactions as unknown[]).length).toBe(1);
  });
});

// ─── POST /api/whatsapp-credits/purchase ────────────────────────────────────────

describe('POST /api/whatsapp-credits/purchase', () => {
  it('creates new account with standard block (2000 credits)', async () => {
    // Plan config lookup for getWaBlockSize (before transaction)
    mockSelect.mockReturnValueOnce(selectReturning([{ credits: 2000 }]));
    const tx = makeTx(null);
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => fn(tx));

    const res = await app.request('/api/whatsapp-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ block: 'standard' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { balance: number; added: number };
    expect(body.added).toBe(2000);
    expect(body.balance).toBe(2000);
    expect(tx.insert).toHaveBeenCalled();
  });

  it('adds to existing balance', async () => {
    // Plan config lookup for getWaBlockSize (before transaction)
    mockSelect.mockReturnValueOnce(selectReturning([{ credits: 5000 }]));
    const tx = makeTx(500);
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => fn(tx));

    const res = await app.request('/api/whatsapp-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ block: 'pro' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { balance: number; added: number };
    expect(body.added).toBe(5000);
    expect(body.balance).toBe(5500);
    expect(tx.update).toHaveBeenCalled();
  });

  it('returns 400 for invalid block', async () => {
    const res = await app.request('/api/whatsapp-credits/purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ block: 'mega' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns correct amounts for all four blocks', async () => {
    const expected = { starter: 500, standard: 2000, pro: 5000, volume: 15000 };
    for (const [block, credits] of Object.entries(expected)) {
      // Plan config lookup for getWaBlockSize (before transaction)
      mockSelect.mockReturnValueOnce(selectReturning([{ credits }]));
      const tx = makeTx(null);
      mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => fn(tx));
      const res = await app.request('/api/whatsapp-credits/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ block }),
      });
      const body = (await res.json()) as { added: number };
      expect(body.added).toBe(credits);
    }
  });
});

// ─── POST /api/whatsapp-credits/classify ────────────────────────────────────────

describe('POST /api/whatsapp-credits/classify', () => {
  it('returns marketing classification for a marketing message', async () => {
    mockClassify.mockResolvedValue({ category: 'marketing', confidence: 'high', reason: 'Marketing copy.' });

    const res = await app.request('/api/whatsapp-credits/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Get 30% off today only!' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { category: string };
    expect(body.category).toBe('marketing');
  });

  it('returns utility classification', async () => {
    mockClassify.mockResolvedValue({ category: 'utility', confidence: 'high', reason: 'Order update.' });

    const res = await app.request('/api/whatsapp-credits/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Your order has shipped.' }),
    });

    const body = (await res.json()) as { category: string };
    expect(body.category).toBe('utility');
  });

  it('returns 400 when text is missing', async () => {
    const res = await app.request('/api/whatsapp-credits/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 when text is empty string', async () => {
    const res = await app.request('/api/whatsapp-credits/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '' }),
    });
    expect(res.status).toBe(400);
  });
});

// ─── POST /api/whatsapp-credits/estimate ────────────────────────────────────────

describe('POST /api/whatsapp-credits/estimate', () => {
  it('returns estimate with category and credit cost', async () => {
    mockQuery.variants.findFirst.mockResolvedValue({ waCategory: 'utility' });
    mockEstimate.mockResolvedValue(8);

    // Mock channel list and balance queries
    mockSelect
      .mockReturnValueOnce({
        // channels query
        from: vi.fn(() => ({
          where: vi.fn(() => Promise.resolve([{ externalId: '+447911123456' }, { externalId: '+380991234567' }])),
        })),
      })
      .mockReturnValueOnce({
        // balance query
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(() => Promise.resolve([{ balance: 500 }])),
          })),
        })),
      });

    const res = await app.request('/api/whatsapp-credits/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ announcementId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.category).toBe('utility');
    expect(body.totalCredits).toBe(8);
    expect(body.currentBalance).toBe(500);
  });

  it('defaults to marketing when no whatsapp variant exists', async () => {
    mockQuery.variants.findFirst.mockResolvedValue(undefined);
    mockEstimate.mockResolvedValue(6);

    mockSelect
      .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => Promise.resolve([])) })) })
      .mockReturnValueOnce({
        from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => Promise.resolve([])) })) })),
      });

    const res = await app.request('/api/whatsapp-credits/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ announcementId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22' }),
    });

    const body = (await res.json()) as { category: string };
    expect(body.category).toBe('marketing');
  });

  it('returns 400 for invalid UUID', async () => {
    const res = await app.request('/api/whatsapp-credits/estimate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ announcementId: 'not-a-uuid' }),
    });
    expect(res.status).toBe(400);
  });
});
