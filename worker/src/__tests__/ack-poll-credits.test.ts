/** An overdue-confirmation nudge email to a partner is paid for by the announcement's payer. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  sendEmail: vi.fn(),
  charge: vi.fn(),
  refund: vi.fn(),
  notify: vi.fn(),
  readOnly: vi.fn(),
}));

vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: h.readOnly }));
vi.mock('../services/mailer.js', () => ({ sendEmail: h.sendEmail }));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: h.notify }));
vi.mock('../senders/discord.js', () => ({ pollDiscordReactions: vi.fn().mockResolvedValue({ hasAck: false }) }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: h.charge,
  refundMessage: h.refund,
}));
vi.mock('../db/index.js', () => ({
  createDb: vi.fn().mockReturnValue({
    query: {
      announcementAcks: { findMany: h.findMany, findFirst: h.findFirst },
      announcements: { findMany: h.findMany, findFirst: h.findFirst },
      channels: { findFirst: h.findFirst },
      platformConnections: { findFirst: h.findFirst },
      deliveryLog: { findFirst: h.findFirst },
    },
    select: vi
      .fn()
      .mockReturnValue({ from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([{ cnt: 0 }]) }) }),
    update: vi.fn().mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) }),
  }),
  announcementAcks: {},
  announcements: {},
  channels: {},
  platformConnections: {},
  deliveryLog: {},
  decryptSecret: vi.fn().mockReturnValue('tok'),
  getSystemSetting: vi.fn().mockResolvedValue('white_check_mark'),
}));

import { NotEnoughCredits } from '../lib/credit-spend.js';
import { processAckPoll } from '../processors/ack-poll.js';

const overdue = {
  id: 'ann1',
  orgId: 'org1',
  createdBy: 'creator',
  payerUserId: 'payer-1',
  title: 'Q4',
  ackDeadlineAt: new Date('2026-11-04T08:00:00Z'),
  maxAckFollowUps: 3,
};

function arrange() {
  h.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([overdue])
    .mockResolvedValueOnce([
      {
        id: 'ack1',
        channelId: 'ch1',
        ackToken: 'tok',
        nudgeCount: 0,
        status: 'pending',
        creditShortNotifiedAt: null as Date | null,
      },
    ]);
  h.findFirst.mockResolvedValue({ id: 'ch1', platform: 'email', externalId: 'p@example.com' });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-04T10:00:00Z'));
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  vi.stubEnv('APP_URL', 'https://app.channelops.io');
  h.sendEmail.mockResolvedValue('id');
  h.notify.mockResolvedValue(undefined);
  h.readOnly.mockResolvedValue(false);
  h.charge.mockResolvedValue({ orgId: 'org1', userId: 'payer-1', type: 'email', reference: 'r' });
});

describe('ack nudge credits', () => {
  it('charges the announcement payer one email credit before the nudge is sent', async () => {
    arrange();
    await processAckPoll();
    expect(h.charge.mock.calls[0]![1]).toMatchObject({
      send: { payerUserId: 'payer-1', orgId: 'org1' },
      platform: 'email',
      externalId: 'p@example.com',
      reference: 'nudge:ack1:1',
    });
    expect(h.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('refunds the nudge when the email fails to send', async () => {
    arrange();
    h.sendEmail.mockRejectedValue(new Error('smtp'));
    await processAckPoll();
    expect(h.refund).toHaveBeenCalledTimes(1);
  });

  it('skips a nudge that cannot be charged for another reason, instead of stopping the poll', async () => {
    arrange();
    h.charge.mockRejectedValue(new Error('No credit price is set for email sends.'));
    await expect(processAckPoll()).resolves.toBeUndefined();
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it('sends no nudge when the payer is short', async () => {
    arrange();
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits.'));
    await processAckPoll();
    expect(h.sendEmail).not.toHaveBeenCalled();
  });

  it('tells the payer and every admin once when a nudge is skipped for lack of credits', async () => {
    arrange();
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await processAckPoll();
    expect(h.notify).toHaveBeenCalledTimes(1);
    const [orgId, subject, body, event, options] = h.notify.mock.calls[0]!;
    expect(orgId).toBe('org1');
    expect(subject).toMatch(/reminder/i);
    expect(body).toContain('Q4');
    expect(event).toBeUndefined();
    expect(options).toEqual({ mandatory: true, alsoUserIds: ['payer-1'] });
  });

  it('does not tell them again on the next poll', async () => {
    h.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([overdue])
      .mockResolvedValueOnce([
        {
          id: 'ack1',
          channelId: 'ch1',
          ackToken: 'tok',
          nudgeCount: 0,
          status: 'pending',
          creditShortNotifiedAt: new Date(),
        },
      ]);
    h.findFirst.mockResolvedValue({ id: 'ch1', platform: 'email', externalId: 'p@example.com' });
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await processAckPoll();
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('tells them once for an announcement, not once for each partner who is overdue', async () => {
    h.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([overdue])
      .mockResolvedValueOnce(
        ['ack1', 'ack2', 'ack3'].map((id) => ({
          id,
          announcementId: 'ann1',
          channelId: 'ch1',
          ackToken: id,
          nudgeCount: 0,
          status: 'pending',
          creditShortNotifiedAt: null,
        })),
      );
    h.findFirst.mockResolvedValue({ id: 'ch1', platform: 'email', externalId: 'p@example.com' });
    h.charge.mockRejectedValue(new NotEnoughCredits('Not enough email credits: short by 1.'));
    await processAckPoll();
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('sends no nudge, and charges nothing, for a read-only organisation', async () => {
    arrange();
    h.readOnly.mockResolvedValue(true);
    await processAckPoll();
    expect(h.charge).not.toHaveBeenCalled();
    expect(h.sendEmail).not.toHaveBeenCalled();
  });
});
