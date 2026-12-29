import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ refund: vi.fn(), hold: vi.fn() }));

vi.mock('../db/index.js', () => ({ creditRates: {}, users: {}, deliveryLog: {}, systemSettings: {} }));
vi.mock('../lib/credit-wallet.js', () => ({ spendCredits: vi.fn(), refundCredits: h.refund }));
vi.mock('../lib/email-limit.js', () => ({
  EmailHeld: class EmailHeld extends Error {},
  holdForEmailLimit: h.hold,
}));

import { EmailHeld } from '../lib/email-limit.js';
import { settleFailedSend } from '../lib/credit-spend.js';

const db = {} as never;
const where = { announcementId: 'a-1', channelId: 'c-1' };

beforeEach(() => vi.clearAllMocks());

describe('an email send that is held (the daily limit or a pause)', () => {
  it('is held, and its credits are given back', async () => {
    const charge = { orgId: 'org-1', userId: 'u-1', type: 'email' as const, reference: 'r' };
    expect(await settleFailedSend(db, charge, new EmailHeld('Held: for a reason'), where)).toBe(true);
    expect(h.refund).toHaveBeenCalledWith(db, charge);
    expect(h.hold).toHaveBeenCalledWith(db, expect.objectContaining(where), 'Held: for a reason');
  });

  it('is held without a refund when nothing was charged yet', async () => {
    expect(await settleFailedSend(db, null, new EmailHeld('Held: for a reason'), where)).toBe(true);
    expect(h.refund).not.toHaveBeenCalled();
    expect(h.hold).toHaveBeenCalledTimes(1);
  });

  it('leaves any other error to the caller', async () => {
    expect(await settleFailedSend(db, null, new Error('provider down'), where)).toBe(false);
    expect(h.hold).not.toHaveBeenCalled();
  });
});
