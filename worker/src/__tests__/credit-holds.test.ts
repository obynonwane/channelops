import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ refund: vi.fn(), held: [] as unknown[], updates: [] as unknown[] }));

vi.mock('../lib/credit-wallet.js', () => ({ refundCredits: h.refund }));

import { releaseHolds } from '../lib/credit-holds.js';

const db = {
  select: () => ({ from: () => ({ where: async () => h.held }) }),
  update: () => ({
    set: (values: unknown) => ({
      where: async () => {
        h.updates.push(values);
      },
    }),
  }),
} as unknown as Parameters<typeof releaseHolds>[0];

beforeEach(() => {
  h.refund.mockReset();
  h.held = [];
  h.updates = [];
});

describe('releaseHolds', () => {
  it('gives each held amount back to the payer and marks the hold released', async () => {
    h.held = [
      { id: 'h1', orgId: 'org', userId: 'payer', creditType: 'sms', amount: 2 },
      { id: 'h2', orgId: 'org', userId: 'payer', creditType: 'whatsapp', amount: 3 },
    ];
    await releaseHolds(db, 'ann-1');
    expect(h.refund).toHaveBeenCalledTimes(2);
    expect(h.refund).toHaveBeenCalledWith(db, {
      orgId: 'org',
      userId: 'payer',
      type: 'sms',
      reference: 'hold:ann-1',
      reason: 'hold_release',
    });
    expect(h.updates).toHaveLength(2);
    expect(h.updates[0]).toMatchObject({ status: 'released' });
  });

  it('does nothing when no credits are set aside', async () => {
    await releaseHolds(db, 'ann-1');
    expect(h.refund).not.toHaveBeenCalled();
    expect(h.updates).toHaveLength(0);
  });

  it('leaves the hold in place when giving the credits back fails, so a retry can finish', async () => {
    h.held = [{ id: 'h1', orgId: 'org', userId: 'payer', creditType: 'sms', amount: 2 }];
    h.refund.mockRejectedValue(new Error('database down'));
    await expect(releaseHolds(db, 'ann-1')).rejects.toThrow('database down');
    expect(h.updates).toHaveLength(0);
  });
});
