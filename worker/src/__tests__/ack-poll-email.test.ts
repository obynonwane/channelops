/**
 * Tests that processAckPoll sends branded HTML emails via sendEmail()
 * for overdue ack nudges, and increments nudge counter on success.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockSendEmail = vi.fn();

vi.mock('../lib/read-only.js', () => ({ orgIsReadOnly: vi.fn().mockResolvedValue(false) }));
vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));
vi.mock('../lib/emit-webhook.js', () => ({ emitWebhookEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/credit-spend.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/credit-spend.js')>()),
  chargeMessage: vi.fn().mockResolvedValue(null),
}));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../senders/discord.js', () => ({ pollDiscordReactions: vi.fn().mockResolvedValue({ hasAck: false }) }));

const mockFindMany = vi.fn();
const mockFindFirst = vi.fn();
const mockSelect = vi.fn();
const mockFrom = vi.fn();
const mockWhere = vi.fn();
const mockUpdate = vi.fn();
const mockSet = vi.fn();
const mockUpdateWhere = vi.fn();

vi.mock('../db/index.js', () => ({
  createDb: vi.fn().mockReturnValue({
    query: {
      announcementAcks: { findMany: mockFindMany, findFirst: mockFindFirst },
      announcements: { findMany: mockFindMany, findFirst: mockFindFirst },
      channels: { findFirst: mockFindFirst },
      platformConnections: { findFirst: mockFindFirst },
      deliveryLog: { findFirst: mockFindFirst },
    },
    select: vi
      .fn()
      .mockReturnValue({ from: mockFrom.mockReturnValue({ where: mockWhere.mockResolvedValue([{ cnt: 0 }]) }) }),
    update: mockUpdate.mockReturnValue({
      set: mockSet.mockReturnValue({ where: mockUpdateWhere.mockResolvedValue([]) }),
    }),
  }),
  announcementAcks: {},
  announcements: {},
  channels: {},
  platformConnections: {},
  deliveryLog: {},
  decryptSecret: vi.fn().mockReturnValue('tok'),
  getSystemSetting: vi.fn().mockResolvedValue('white_check_mark'),
}));

const NOW = new Date('2026-11-04T10:00:00Z');
const PAST = new Date(NOW.getTime() - 2 * 3_600_000); // 2 hours ago

describe('processAckPoll — overdue nudge emails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    mockSendEmail.mockResolvedValue('msg-ack');
    vi.stubEnv('DATABASE_URL', 'postgres://test');
    vi.stubEnv('APP_URL', 'https://app.channelops.io');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('sends a branded HTML nudge email via sendEmail for overdue pending ack', async () => {
    // No pending reaction-poll acks (phase 1 returns empty)
    mockFindMany.mockResolvedValueOnce([]); // pendingAcks (reaction poll)
    // No approaching-deadline announcements (phase 2)
    mockFindMany.mockResolvedValueOnce([]); // approachingDeadlineAnns
    // One overdue announcement (phase 3)
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ann1',
        orgId: 'org1',
        title: 'Q4 Compliance',
        ackDeadlineAt: PAST,
        maxAckFollowUps: 3,
      },
    ]);
    // One pending ack for it
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ack1',
        announcementId: 'ann1',
        channelId: 'ch1',
        ackToken: 'tok-abc',
        nudgeCount: 0,
        status: 'pending',
      },
    ]);
    // Email channel lookup
    mockFindFirst.mockResolvedValueOnce({
      id: 'ch1',
      platform: 'email',
      externalId: 'partner@acme.com',
    });

    const { processAckPoll } = await import('../processors/ack-poll.js');
    await processAckPoll();

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.to).toBe('partner@acme.com');
    expect(call.subject).toContain('Q4 Compliance');
    expect(call.html).toContain('<!DOCTYPE html>');
    expect(call.html).toContain('#C84000');
    expect(call.html).toContain('https://app.channelops.io/ack/tok-abc');
    expect(call.text).toContain('https://app.channelops.io/ack/tok-abc');
  });

  it('increments nudge counter after successful send', async () => {
    mockFindMany.mockResolvedValueOnce([]); // pendingAcks
    mockFindMany.mockResolvedValueOnce([]); // approachingDeadlineAnns
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ann1',
        orgId: 'org1',
        title: 'Policy Update',
        ackDeadlineAt: PAST,
        maxAckFollowUps: 3,
      },
    ]);
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ack2',
        announcementId: 'ann1',
        channelId: 'ch1',
        ackToken: 'tok-xyz',
        nudgeCount: 1,
        status: 'pending',
      },
    ]);
    mockFindFirst.mockResolvedValueOnce({ id: 'ch1', platform: 'email', externalId: 'x@y.com' });

    const { processAckPoll } = await import('../processors/ack-poll.js');
    await processAckPoll();

    // update() → set() → where() should have been called to bump nudgeCount
    expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ nudgeCount: 2 }));
  });

  it('skips send when nudgeCount >= maxAckFollowUps', async () => {
    mockFindMany.mockResolvedValueOnce([]); // pendingAcks
    mockFindMany.mockResolvedValueOnce([]); // approachingDeadlineAnns
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ann1',
        orgId: 'org1',
        title: 'Overdue Ann',
        ackDeadlineAt: PAST,
        maxAckFollowUps: 3,
      },
    ]);
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ack3',
        announcementId: 'ann1',
        channelId: 'ch1',
        ackToken: 'tok',
        nudgeCount: 3,
        status: 'pending', // at cap
      },
    ]);

    const { processAckPoll } = await import('../processors/ack-poll.js');
    await processAckPoll();

    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('does not throw when sendEmail rejects', async () => {
    mockSendEmail.mockRejectedValueOnce(new Error('SMTP timeout'));

    mockFindMany.mockResolvedValueOnce([]); // pendingAcks
    mockFindMany.mockResolvedValueOnce([]); // approachingDeadlineAnns
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ann1',
        orgId: 'org1',
        title: 'Test',
        ackDeadlineAt: PAST,
        maxAckFollowUps: 3,
      },
    ]);
    mockFindMany.mockResolvedValueOnce([
      {
        id: 'ack4',
        announcementId: 'ann1',
        channelId: 'ch1',
        ackToken: 'tok',
        nudgeCount: 0,
        status: 'pending',
      },
    ]);
    mockFindFirst.mockResolvedValueOnce({ id: 'ch1', platform: 'email', externalId: 'x@y.com' });

    const { processAckPoll } = await import('../processors/ack-poll.js');
    await expect(processAckPoll()).resolves.not.toThrow();
    // nudge counter should NOT be incremented on failure
    expect(mockSet).not.toHaveBeenCalled();
  });
});
