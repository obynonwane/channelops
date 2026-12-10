import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findRate, findUser, setting, spend, refund } = vi.hoisted(() => ({
  findRate: vi.fn(),
  findUser: vi.fn(),
  setting: vi.fn(),
  spend: vi.fn(),
  refund: vi.fn(),
}));

vi.mock('../db/index.js', () => ({
  creditRates: {},
  users: {},
  getSystemSetting: setting,
}));
vi.mock('../lib/credit-wallet.js', () => ({ spendCredits: spend, refundCredits: refund }));

import { chargeMessage, creditsEnforced, NotEnoughCredits, refundMessage } from '../lib/credit-spend.js';

const db = { query: { creditRates: { findFirst: findRate }, users: { findFirst: findUser } } } as never;
const send = { orgId: 'org-1', createdBy: 'creator', payerUserId: 'payer' };
const email = { send, platform: 'email', externalId: 'a@b.co', reference: 'send:1:2' };

beforeEach(() => {
  vi.clearAllMocks();
  setting.mockResolvedValue('true');
  findRate.mockResolvedValue({ creditsPerSend: 1 });
  spend.mockResolvedValue({ ok: true });
  findUser.mockResolvedValue({ name: 'Pat Payer' });
});

describe('creditsEnforced', () => {
  it('reads the staff switch', async () => {
    setting.mockResolvedValue('false');
    expect(await creditsEnforced()).toBe(false);
    setting.mockResolvedValue('true');
    expect(await creditsEnforced()).toBe(true);
  });
});

describe('chargeMessage', () => {
  it('charges nothing while credits are not switched on', async () => {
    setting.mockResolvedValue('false');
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
