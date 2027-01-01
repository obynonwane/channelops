/** A scheduled send whose payer is short of credits is held, not failed; the payer and the admins are told once; it runs when credits arrive. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  findFirst: vi.fn(),
  set: vi.fn(),
  rows: vi.fn(),
  notify: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: h.notify }));
vi.mock('../processors/channel-dispatch.js', () => ({ processChannelDispatch: h.dispatch }));
vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: { deliveryLog: { findFirst: h.findFirst } },
    update: vi.fn(() => ({ set: h.set })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({
          innerJoin: vi.fn(() => ({ where: vi.fn(() => ({ orderBy: vi.fn(() => ({ limit: h.rows })) })) })),
        })),
      })),
    })),
  })),
  deliveryLog: {},
  announcements: {},
  channels: {},
}));

import { holdForCredits } from '../lib/held-sends.js';
import { READ_ONLY_REASON } from '../lib/read-only.js';
import { processHeldSends } from '../processors/held-sends.js';

const hold = {
  orgId: 'org-1',
  announcementId: 'ann-1',
  channelId: 'ch-1',
  payerUserId: 'payer-1',
  reason: 'Not enough SMS credits: short by 2.',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
  h.notify.mockResolvedValue(undefined);
  h.dispatch.mockResolvedValue(undefined);
});

describe('holdForCredits', () => {
  it('marks the delivery held with the reason, and tells the payer and every admin whatever their preferences', async () => {
    h.findFirst.mockResolvedValue(undefined);
    await holdForCredits(createDbStub(), hold);
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'held', error: hold.reason }));
    expect(h.notify).toHaveBeenCalledTimes(1);
    const [orgId, subject, body, event, options] = h.notify.mock.calls[0]!;
    expect(orgId).toBe('org-1');
    expect(subject).toMatch(/on hold/i);
    expect(body).toContain(hold.reason);
    expect(event).toBeUndefined();
    expect(options).toEqual({ mandatory: true, alsoUserIds: ['payer-1'] });
  });

  it('does not tell anyone again when another channel of the same announcement is already held', async () => {
    h.findFirst.mockResolvedValue({ id: 'other' });
    await holdForCredits(createDbStub(), hold);
    expect(h.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'held' }));
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('still holds the send when the notification fails', async () => {
    h.findFirst.mockResolvedValue(undefined);
    h.notify.mockRejectedValue(new Error('mail down'));
    await expect(holdForCredits(createDbStub(), hold)).resolves.toBeUndefined();
    expect(h.set).toHaveBeenCalled();
  });
});

describe('processHeldSends', () => {
  const row = (id: string) => ({
    id,
    announcementId: id,
    channelId: `ch-${id}`,
    env: 'live',
    orgId: 'org-1',
    payerUserId: 'payer-1',
    createdBy: 'creator',
    title: 'Q4 update',
  });

  it('tries each held send again, and one failing does not stop the others', async () => {
    h.rows.mockResolvedValueOnce([]).mockResolvedValueOnce([row('a'), row('b')]);
    h.dispatch.mockRejectedValueOnce(new Error('provider down')).mockResolvedValueOnce(undefined);
    await processHeldSends();
    expect(h.dispatch).toHaveBeenCalledTimes(2);
    expect(h.dispatch).toHaveBeenCalledWith({ announcementId: 'a', channelId: 'ch-a', env: 'live' });
  });

  it('gives up on a send held for more than a week, says why, and tells the payer and admins once', async () => {
    h.rows
      .mockResolvedValueOnce([row('old'), { ...row('old'), id: 'old2', channelId: 'ch-old2' }])
      .mockResolvedValueOnce([]);
    await processHeldSends();
    expect(h.dispatch).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', error: expect.stringMatching(/credits.*7 days/i) }),
    );
    expect(h.notify).toHaveBeenCalledTimes(1);
    expect(h.notify.mock.calls[0]![4]).toEqual({ mandatory: true, alsoUserIds: ['payer-1'] });
  });

  it('says the sending limit held it, when that is why an old send was held', async () => {
    h.rows
      .mockResolvedValueOnce([
        {
          ...row('old'),
          error: 'Held: this sending domain reached its daily email limit. It will go out automatically tomorrow.',
        },
      ])
      .mockResolvedValueOnce([]);
    await processHeldSends();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', error: expect.stringMatching(/daily email limit.*7 days/i) }),
    );
    expect(h.notify.mock.calls[0]![1]).toMatch(/daily email limit/i);
  });

  it('says a payment was overdue, not that credits ran out, when the send was held for payment', async () => {
    h.rows.mockResolvedValueOnce([{ ...row('old'), error: READ_ONLY_REASON }]).mockResolvedValueOnce([]);
    await processHeldSends();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', error: expect.stringMatching(/payment.*overdue.*7 days/i) }),
    );
    expect(h.notify.mock.calls[0]![1]).toMatch(/payment overdue/i);
    expect(h.notify.mock.calls[0]![2]).not.toMatch(/credits/i);
  });
  it('says the linked WhatsApp number could not send it, when that is why an old send was held', async () => {
    h.rows
      .mockResolvedValueOnce([
        {
          ...row('old'),
          error: 'Waiting to send from the linked WhatsApp number: This number reached its limit of 50 messages today.',
        },
      ])
      .mockResolvedValueOnce([]);
    await processHeldSends();
    expect(h.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', error: expect.stringMatching(/linked WhatsApp number.*7 days/i) }),
    );
    expect(h.notify.mock.calls[0]![2]).not.toMatch(/credits/i);
  });
});

function createDbStub() {
  const db = {
    query: { deliveryLog: { findFirst: h.findFirst } },
    update: vi.fn(() => ({ set: h.set })),
    execute: vi.fn().mockResolvedValue([]),
    transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
  };
  return db as never;
}
