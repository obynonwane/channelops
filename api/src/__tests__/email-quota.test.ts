import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockSelect, mockUpdate } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal<typeof import('drizzle-orm')>()),
  eq:  vi.fn(() => ({})),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) =>
    `${strings.join('?')} (${values.join(',')})`
  ),
}));

vi.mock('../db/index.js', () => ({
  orgs:        { emailMsgsThisMonth: 'emailMsgsThisMonth', id: 'id', plan: 'plan', planOverrideEmailMonthlyCap: 'planOverrideEmailMonthlyCap' },
  planConfigs: { plan: 'plan', emailMonthlyCap: 'emailMonthlyCap' },
}));

const mockDb = {
  select:  mockSelect,
  update:  mockUpdate,
};

import {
  getEmailUsage,
  getEmailCap,
  checkEmailQuota,
  recordEmailSends,
  EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS,
} from '../services/email-quota.js';

function selectReturning(rows: unknown[]) {
  return {
    from: vi.fn(() => ({
      where: vi.fn(() => ({
        limit: vi.fn(() => Promise.resolve(rows)),
      })),
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── constants ─────────────────────────────────────────────────────────────────

describe('EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS', () => {
  it('is 250 cents ($2.50 / 1,000)', () => {
    expect(EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS).toBe(250);
  });
});

// ─── getEmailUsage ─────────────────────────────────────────────────────────────

describe('getEmailUsage', () => {
  it('returns the current month count', async () => {
    mockSelect.mockReturnValueOnce(selectReturning([{ emailMsgsThisMonth: 4200 }]));
    const usage = await getEmailUsage(mockDb as never, 'org-1');
    expect(usage).toBe(4200);
  });

  it('returns 0 when org has no row', async () => {
    mockSelect.mockReturnValueOnce(selectReturning([]));
    const usage = await getEmailUsage(mockDb as never, 'org-1');
    expect(usage).toBe(0);
  });
});

// ─── getEmailCap ───────────────────────────────────────────────────────────────

describe('getEmailCap', () => {
  it('returns plan_configs cap for the org plan', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ plan: 'pro', planOverrideEmailMonthlyCap: null }]))
      .mockReturnValueOnce(selectReturning([{ emailMonthlyCap: 15000 }]));
    const cap = await getEmailCap(mockDb as never, 'org-1');
    expect(cap).toBe(15000);
  });

  it('returns planOverrideEmailMonthlyCap when set', async () => {
    mockSelect.mockReturnValueOnce(selectReturning([{ plan: 'starter', planOverrideEmailMonthlyCap: 50000 }]));
    const cap = await getEmailCap(mockDb as never, 'org-1');
    expect(cap).toBe(50000);
  });

  it('falls back to 10000 when org not found', async () => {
    mockSelect.mockReturnValueOnce(selectReturning([]));
    const cap = await getEmailCap(mockDb as never, 'org-1');
    expect(cap).toBe(10000);
  });

  it('falls back to 10000 when plan_configs has no row', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ plan: 'growth', planOverrideEmailMonthlyCap: null }]))
      .mockReturnValueOnce(selectReturning([]));
    const cap = await getEmailCap(mockDb as never, 'org-1');
    expect(cap).toBe(10000);
  });
});

// ─── checkEmailQuota ───────────────────────────────────────────────────────────

describe('checkEmailQuota', () => {
  it('resolves when recipient count is 0', async () => {
    await expect(checkEmailQuota(mockDb as never, 'org-1', 0)).resolves.toBeUndefined();
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it('resolves when within remaining quota', async () => {
    // getEmailUsage → 2000 used; getEmailCap → org select + plan_configs select
    mockSelect
      .mockReturnValueOnce(selectReturning([{ emailMsgsThisMonth: 2000 }]))          // usage
      .mockReturnValueOnce(selectReturning([{ plan: 'pro', planOverrideEmailMonthlyCap: null }])) // cap: org
      .mockReturnValueOnce(selectReturning([{ emailMonthlyCap: 15000 }]));             // cap: plan
    await expect(checkEmailQuota(mockDb as never, 'org-1', 1000)).resolves.toBeUndefined();
  });

  it('throws when recipients would exceed remaining quota', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ emailMsgsThisMonth: 9500 }]))           // usage: 9500
      .mockReturnValueOnce(selectReturning([{ plan: 'starter', planOverrideEmailMonthlyCap: null }]))
      .mockReturnValueOnce(selectReturning([{ emailMonthlyCap: 10000 }]));             // cap: 10000
    // remaining = 500; sending 600 would overage by 100
    await expect(checkEmailQuota(mockDb as never, 'org-1', 600))
      .rejects.toThrow(/Email quota exceeded/);
  });

  it('error message includes remaining and cap', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ emailMsgsThisMonth: 9800 }]))
      .mockReturnValueOnce(selectReturning([{ plan: 'starter', planOverrideEmailMonthlyCap: null }]))
      .mockReturnValueOnce(selectReturning([{ emailMonthlyCap: 10000 }]));
    await expect(checkEmailQuota(mockDb as never, 'org-1', 500))
      .rejects.toThrow(/200.*10,000/);
  });

  it('resolves when exactly at cap limit', async () => {
    mockSelect
      .mockReturnValueOnce(selectReturning([{ emailMsgsThisMonth: 9000 }]))
      .mockReturnValueOnce(selectReturning([{ plan: 'starter', planOverrideEmailMonthlyCap: null }]))
      .mockReturnValueOnce(selectReturning([{ emailMonthlyCap: 10000 }]));
    await expect(checkEmailQuota(mockDb as never, 'org-1', 1000)).resolves.toBeUndefined();
  });
});

// ─── recordEmailSends ──────────────────────────────────────────────────────────

describe('recordEmailSends', () => {
  it('does nothing when count is 0', async () => {
    await recordEmailSends(mockDb as never, 'org-1', 0);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('issues an UPDATE with the count', async () => {
    mockUpdate.mockReturnValueOnce({
      set: vi.fn(() => ({ where: vi.fn(() => Promise.resolve()) })),
    });
    await recordEmailSends(mockDb as never, 'org-1', 5);
    expect(mockUpdate).toHaveBeenCalledOnce();
  });
});
