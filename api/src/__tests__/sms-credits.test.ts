import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const { mockSelect, mockInsert, mockUpdate, mockTx } = vi.hoisted(() => {
  const mockUpdate = vi.fn();
  const mockInsert = vi.fn();
  const mockSelect = vi.fn();
  const mockTx = vi.fn();
  return { mockSelect, mockInsert, mockUpdate, mockTx };
});

vi.mock('../database.js', () => ({
  getDb: vi.fn(() => ({
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
    transaction: mockTx,
    query: {
      smsCreditAccounts: { findFirst: vi.fn() },
      smsNumbers: { findFirst: vi.fn() },
    },
  })),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(
    async (c: { get: (k: string) => string; set: (k: string, v: string) => void }, next: () => Promise<void>) => {
      c.set('orgId', 'org-abc');
      c.set('userId', 'user-abc');
      await next();
    },
  ),
}));

vi.mock('../db/index.js', () => ({
  smsCreditAccounts: { orgId: 'org_id', balance: 'balance' },
  smsCreditTransactions: {},
  smsNumbers: { orgId: 'org_id', status: 'status', id: 'id' },
  planConfigs: {
    plan: 'plan',
    smsCreditMonthly: 'sms_credits_monthly',
    smsReservationCost3mo: 'sms_reservation_cost_3mo',
    smsReservationCost6mo: 'sms_reservation_cost_6mo',
    smsReservationCost12mo: 'sms_reservation_cost_12mo',
  },
  orgs: { id: 'id', plan: 'plan' },
}));

import { smsCreditRoute, smsNumberRoute } from '../routes/sms-credits.js';
import { getDb } from '../database.js';

function makeDb(overrides: Record<string, unknown> = {}) {
  return getDb() as ReturnType<typeof getDb> &
    Record<string, unknown> & {
      query: {
        smsCreditAccounts: { findFirst: ReturnType<typeof vi.fn> };
        smsNumbers: { findFirst: ReturnType<typeof vi.fn> };
      };
    };
}

async function callCredit(method: string, path: string, body?: unknown): Promise<Response> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  return smsCreditRoute.fetch(new Request(`http://localhost${path}`, init));
}

async function callNumber(method: string, path: string, body?: unknown): Promise<Response> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  return smsNumberRoute.fetch(new Request(`http://localhost${path}`, init));
}

// ─── GET /api/sms/credits ─────────────────────────────────────────────────────

describe('GET /api/sms/credits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns balance 0 and empty transactions when no account', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }));

    const res = await callCredit('GET', '/');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { balance: number; transactions: unknown[] };
    expect(data.balance).toBe(0);
    expect(data.transactions).toEqual([]);
  });

  it('returns balance and recent transactions when account exists', async () => {
    let callCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(callCount++ === 0 ? [{ balance: 500 }] : []),
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ id: 'txn-1', type: 'purchase', amount: 500 }]),
          }),
        }),
      }),
    }));

    const res = await callCredit('GET', '/');
    expect(res.status).toBe(200);
  });
});

// ─── POST /api/sms/credits/purchase ──────────────────────────────────────────

describe('POST /api/sms/credits/purchase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 for unknown block', async () => {
    const res = await callCredit('POST', '/purchase', { block: 'mega' });
    expect(res.status).toBe(400);
  });

  it('adds 500 credits for starter block (no existing account)', async () => {
    // Plan config lookup for getSmsBlockSize (before transaction)
    mockSelect.mockReturnValueOnce({
      from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ smsCredits: 500 }]) })) })),
    });

    mockTx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        select: vi.fn(() => ({
          from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })),
        })),
        insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([{ balance: 500 }]) })),
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      };
      await fn(tx);
    });

    const res = await callCredit('POST', '/purchase', { block: 'starter' });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { balance: number; added: number };
    expect(data.added).toBe(500);
    expect(data.balance).toBe(500);
  });

  it('adds 2000 credits for standard block', async () => {
    // Plan config lookup for getSmsBlockSize (before transaction)
    mockSelect.mockReturnValueOnce({
      from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ smsCredits: 2000 }]) })) })),
    });

    mockTx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        select: vi.fn(() => ({
          from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ balance: 0 }]) })) })),
        })),
        insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      };
      await fn(tx);
    });

    const res = await callCredit('POST', '/purchase', { block: 'standard' });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { added: number };
    expect(data.added).toBe(2000);
  });
});

// ─── GET /api/sms/number ─────────────────────────────────────────────────────

describe('GET /api/sms/number', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns status none when no active number', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }));

    const res = await callNumber('GET', '/');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string };
    expect(data.status).toBe('none');
  });

  it('returns number with daysRemaining when active', async () => {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              id: 'num-1',
              phoneNumber: '+14155550123',
              status: 'active',
              expiresAt,
            },
          ]),
        }),
      }),
    }));

    const res = await callNumber('GET', '/');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { phoneNumber: string; daysRemaining: number };
    expect(data.phoneNumber).toBe('+14155550123');
    expect(data.daysRemaining).toBeGreaterThan(0);
  });
});

// ─── POST /api/sms/number/activate ───────────────────────────────────────────

describe('POST /api/sms/number/activate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'ACtest');
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'tokentest');
    vi.stubEnv('APP_URL', 'https://app.test');
  });

  it('returns 409 if active number already exists', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ id: 'num-1', status: 'active' }]),
        }),
      }),
    }));

    const res = await callNumber('POST', '/activate', { months: 12 });
    expect(res.status).toBe(409);
  });

  it('returns 402 when insufficient credits', async () => {
    let callCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(callCount++ === 0 ? [] : [{ balance: 10 }]),
        }),
      }),
    }));

    const res = await callNumber('POST', '/activate', { months: 12 });
    expect(res.status).toBe(402);
    const data = (await res.json()) as { error: string };
    expect(data.error).toContain('Insufficient');
  });

  it('returns 400 for invalid months value', async () => {
    const res = await callNumber('POST', '/activate', { months: 7 });
    expect(res.status).toBe(400);
  });

  it('returns 503 when Twilio env creds are missing', async () => {
    vi.stubEnv('TWILIO_ACCOUNT_SID', '');
    vi.stubEnv('TWILIO_AUTH_TOKEN', '');

    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(selectCallCount++ === 0 ? [] : [{ balance: 200 }]),
        }),
      }),
    }));

    const res = await callNumber('POST', '/activate', { months: 12 });
    expect(res.status).toBe(503);
    const data = (await res.json()) as { error: string };
    expect(data.error).toContain('not configured');
  });

  it('returns 502 when Twilio API fails', async () => {
    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(selectCallCount++ === 0 ? [] : [{ balance: 200 }]),
        }),
      }),
    }));

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ message: 'No numbers available' }),
      }),
    );

    const res = await callNumber('POST', '/activate', { months: 12 });
    expect(res.status).toBe(502);
    const data = (await res.json()) as { error: string };
    expect(data.error).toContain('No numbers available');
  });

  it('provisions number for 3 months and deducts 45 credits', async () => {
    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(selectCallCount++ === 0 ? [] : [{ balance: 100 }]),
        }),
      }),
    }));

    mockTx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
        insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      };
      await fn(tx);
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ sid: 'PNxxx', phone_number: '+14155550200' }),
      }),
    );

    const res = await callNumber('POST', '/activate', { months: 3 });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { balance: number };
    expect(data.balance).toBe(55); // 100 - 45
  });

  it('provisions number and deducts credits on success', async () => {
    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(selectCallCount++ === 0 ? [] : [{ balance: 200 }]),
        }),
      }),
    }));

    mockTx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
        insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      };
      await fn(tx);
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ sid: 'PNabc123', phone_number: '+14155550199' }),
      }),
    );

    const res = await callNumber('POST', '/activate', { months: 12 });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { phoneNumber: string; balance: number };
    expect(data.phoneNumber).toBe('+14155550199');
    expect(data.balance).toBe(50); // 200 - 150
  });
});

// ─── POST /api/sms/number/renew ───────────────────────────────────────────────

describe('POST /api/sms/number/renew', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'ACtest');
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'tokentest');
  });

  it('returns 404 when no active number', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }));

    const res = await callNumber('POST', '/renew', { months: 6 });
    expect(res.status).toBe(404);
  });

  it('returns 402 when insufficient credits for renewal', async () => {
    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(
            selectCallCount++ === 0
              ? [
                  {
                    id: 'num-1',
                    phoneNumber: '+14155550123',
                    status: 'active',
                    expiresAt: new Date('2027-01-01T00:00:00Z'),
                  },
                ]
              : [{ balance: 10 }],
          ),
        }),
      }),
    }));

    const res = await callNumber('POST', '/renew', { months: 6 });
    expect(res.status).toBe(402);
    const data = (await res.json()) as { error: string };
    expect(data.error).toContain('Insufficient');
  });

  it('extends expiresAt from current expiry and deducts credits', async () => {
    const currentExpiry = new Date('2027-01-01T00:00:00Z');
    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi
            .fn()
            .mockResolvedValue(
              selectCallCount++ === 0
                ? [{ id: 'num-1', phoneNumber: '+14155550123', status: 'active', expiresAt: currentExpiry }]
                : [{ balance: 200 }],
            ),
        }),
      }),
    }));

    mockTx.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
        insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
      };
      await fn(tx);
    });

    const res = await callNumber('POST', '/renew', { months: 6 });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { expiresAt: string; balance: number };
    // expiresAt should be 6 months after currentExpiry (2027-07-01)
    expect(new Date(data.expiresAt).getFullYear()).toBe(2027);
    expect(new Date(data.expiresAt).getMonth()).toBe(6); // July = month index 6
    expect(data.balance).toBe(120); // 200 - 80
  });
});

// ─── DELETE /api/sms/number ───────────────────────────────────────────────────

describe('DELETE /api/sms/number', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('TWILIO_ACCOUNT_SID', 'ACtest');
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'tokentest');
  });

  it('returns 404 when no active number', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }));

    const res = await callNumber('DELETE', '/');
    expect(res.status).toBe(404);
  });

  it('calls Twilio DELETE and marks number released', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi
            .fn()
            .mockResolvedValue([
              { id: 'num-1', twilioNumberSid: 'PNabc', phoneNumber: '+14155550123', status: 'active' },
            ]),
        }),
      }),
    }));

    mockUpdate.mockImplementation(() => ({
      set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
    }));

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', mockFetch);

    const res = await callNumber('DELETE', '/');
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean };
    expect(data.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('PNabc'),
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('still marks number released when Twilio DELETE throws (fire-and-forget)', async () => {
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi
            .fn()
            .mockResolvedValue([
              { id: 'num-2', twilioNumberSid: 'PNerr', phoneNumber: '+14155550124', status: 'active' },
            ]),
        }),
      }),
    }));

    mockUpdate.mockImplementation(() => ({
      set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
    }));

    const mockFetch = vi.fn().mockRejectedValue(new Error('network timeout'));
    vi.stubGlobal('fetch', mockFetch);

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await callNumber('DELETE', '/');
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledOnce();
    consoleSpy.mockRestore();
  });
});
