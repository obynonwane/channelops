import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  enforced: vi.fn(),
  price: vi.fn(),
  spend: vi.fn(),
  refund: vi.fn(),
}));

vi.mock('../lib/credit-spend.js', () => ({ creditsEnforced: h.enforced, aiPrice: h.price }));
vi.mock('../lib/credit-wallet.js', () => ({ spendCredits: h.spend, refundCredits: h.refund }));

import { AiCreditsError, withAiCredits } from '../lib/ai-credits.js';

const db = {} as never;

beforeEach(() => {
  vi.resetAllMocks();
  h.enforced.mockResolvedValue(true);
  h.price.mockResolvedValue(2);
  h.spend.mockResolvedValue({ ok: true });
  h.refund.mockResolvedValue(undefined);
});

describe('withAiCredits (worker)', () => {
  it('runs the call and charges nothing while credits are not switched on', async () => {
    h.enforced.mockResolvedValue(false);
    const run = vi.fn().mockResolvedValue('ok');
    expect(await withAiCredits(db, 'org-1', 'draft', run)).toBe('ok');
    expect(h.spend).not.toHaveBeenCalled();
  });

  it('charges the team shared credits, by the tier, before the call', async () => {
    const run = vi.fn().mockResolvedValue('ok');
    await withAiCredits(db, 'org-1', 'draft', run);
    expect(h.price).toHaveBeenCalledWith(db, 'draft');
    expect(h.spend.mock.calls[0]![1]).toMatchObject({ orgId: 'org-1', userId: null, type: 'ai', amount: 2 });
    expect(h.spend.mock.invocationCallOrder[0]!).toBeLessThan(run.mock.invocationCallOrder[0]!);
  });

  it('refuses with a plain message and does not make the call when the shared credits are short', async () => {
    h.spend.mockResolvedValue({ ok: false, shortBy: 2, balance: 0 });
    const run = vi.fn();
    const err = await withAiCredits(db, 'org-1', 'draft', run).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiCreditsError);
    expect((err as Error).message).toMatch(/AI credits.*short by 2/);
    expect(run).not.toHaveBeenCalled();
  });

  it('gives the credits back when the call fails', async () => {
    const run = vi.fn().mockRejectedValue(new Error('overloaded'));
    await expect(withAiCredits(db, 'org-1', 'draft', run)).rejects.toThrow('overloaded');
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(h.refund.mock.calls[0]![1]).toMatchObject({ orgId: 'org-1', userId: null, type: 'ai' });
  });

  it('says plainly when no price is set', async () => {
    h.price.mockResolvedValue(null);
    await expect(withAiCredits(db, 'org-1', 'draft', vi.fn())).rejects.toThrow(/No credit price is set for AI/);
  });
});
