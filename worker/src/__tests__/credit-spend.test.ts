import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findRate, findUser, findSetting, spend, refund } = vi.hoisted(() => ({
  findRate: vi.fn(),
  findUser: vi.fn(),
  findSetting: vi.fn(),
  spend: vi.fn(),
  refund: vi.fn(),
}));

vi.mock('../db/index.js', () => ({
  creditRates: {},
  users: {},
  deliveryLog: {},
  systemSettings: {},
}));
vi.mock('../lib/credit-wallet.js', () => ({ spendCredits: spend, refundCredits: refund }));

import { chargeMessage, creditsEnforced, NotEnoughCredits, refundMessage } from '../lib/credit-spend.js';

const db = {
  query: {
    creditRates: { findFirst: findRate },
    users: { findFirst: findUser },
    systemSettings: { findFirst: findSetting },
  },
} as never;
const send = { orgId: 'org-1', createdBy: 'creator', payerUserId: 'payer' };
const email = { send, platform: 'email', externalId: 'a@b.co', reference: 'send:1:2' };

beforeEach(() => {
  vi.clearAllMocks();
  findSetting.mockResolvedValue({ value: 'true' });
  findRate.mockResolvedValue({ creditsPerSend: 1 });
  spend.mockResolvedValue({ ok: true });
  findUser.mockResolvedValue({ name: 'Pat Payer' });
});

describe('creditsEnforced', () => {
  it('reads the staff switch', async () => {
    findSetting.mockResolvedValue({ value: 'false' });
    expect(await creditsEnforced(db)).toBe(false);
    findSetting.mockResolvedValue({ value: 'true' });
    expect(await creditsEnforced(db)).toBe(true);
  });
});

describe('creditsEnforced read failures', () => {
  it('throws instead of treating a failed read as credits off', async () => {
    findSetting.mockRejectedValue(new Error('connection lost'));
    await expect(creditsEnforced(db)).rejects.toThrow('connection lost');
    await expect(chargeMessage(db, email)).rejects.toThrow('connection lost');
  });

  it('uses the switch the caller already read, without reading it again', async () => {
    findSetting.mockRejectedValue(new Error('would be read again'));
    expect(await chargeMessage(db, { ...email, enforced: true })).not.toBeNull();
    expect(await chargeMessage(db, { ...email, enforced: false })).toBeNull();
  });
});

describe('chargeMessage', () => {
  it('charges nothing while credits are not switched on', async () => {
    findSetting.mockResolvedValue({ value: 'false' });
    expect(await chargeMessage(db, email)).toBeNull();
    expect(spend).not.toHaveBeenCalled();
  });

  it('charges nothing for platforms without credits, and for SMS sent from the customer own account', async () => {
    expect(await chargeMessage(db, { ...email, platform: 'slack' })).toBeNull();
    expect(await chargeMessage(db, { ...email, platform: 'sms', ownAccount: true })).toBeNull();
    expect(spend).not.toHaveBeenCalled();
  });

  it('takes the rate in settings from the payer wallet, once per reference', async () => {
    findRate.mockResolvedValue({ creditsPerSend: 3 });
    const charge = await chargeMessage(db, { ...email, platform: 'sms', externalId: '+14155550100' });
    expect(spend).toHaveBeenCalledWith(db, {
      orgId: 'org-1',
      userId: 'payer',
      type: 'sms',
      amount: 3,
      reference: 'send:1:2',
    });
    expect(charge).toEqual({ orgId: 'org-1', userId: 'payer', type: 'sms', reference: 'send:1:2' });
  });

  it('charges the creator when no payer is stored', async () => {
    await chargeMessage(db, { ...email, send: { ...send, payerUserId: null } });
    expect(spend.mock.calls[0]![1]).toMatchObject({ userId: 'creator' });
  });

  it('refuses a message the wallet cannot cover, naming the type, the credits short and the payer', async () => {
    spend.mockResolvedValue({ ok: false, shortBy: 2, balance: 1 });
    const err = await chargeMessage(db, email).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotEnoughCredits);
    expect((err as Error).message).toMatch(/Not enough email credits.*Pat Payer.*short by 2/);
  });

  it('refuses a send that has no price set', async () => {
    findRate.mockResolvedValue(undefined);
    await expect(chargeMessage(db, email)).rejects.toThrow(/No credit price is set for email/);
    expect(spend).not.toHaveBeenCalled();
  });
});

describe('refundMessage', () => {
  it('returns the credits of a charge, and does nothing when nothing was charged', async () => {
    await refundMessage(db, null);
    expect(refund).not.toHaveBeenCalled();
    const charge = { orgId: 'org-1', userId: 'payer', type: 'email', reference: 'send:1:2' };
    await refundMessage(db, charge);
    expect(refund).toHaveBeenCalledWith(db, charge);
  });
});

describe('holdIfScheduled', () => {
  const scheduled = { orgId: 'org-1', sendAt: new Date('2026-12-01T08:00:00Z'), payerUserId: 'p', createdBy: 'c' };

  it('holds a live scheduled send and names the payer, falling back to the author', async () => {
    const { holdIfScheduled } = await import('../lib/credit-spend.js');
    expect(holdIfScheduled(scheduled, 'live')).toEqual({ orgId: 'org-1', payerUserId: 'p' });
    expect(holdIfScheduled({ ...scheduled, payerUserId: null }, 'live')).toEqual({ orgId: 'org-1', payerUserId: 'c' });
  });

  it('never holds a send that was not scheduled or a test send', async () => {
    const { holdIfScheduled } = await import('../lib/credit-spend.js');
    expect(holdIfScheduled({ ...scheduled, sendAt: null }, 'live')).toBeUndefined();
    expect(holdIfScheduled(scheduled, 'test')).toBeUndefined();
  });
});
