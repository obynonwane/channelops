/** An organisation whose grace period ended unpaid is read-only: nothing is sent on any channel, free ones included. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  org: vi.fn(),
  set: vi.fn(),
  reminder: vi.fn(),
  targets: vi.fn(),
  correction: vi.fn(),
  announcement: vi.fn(),
  deliveries: vi.fn(),
  escalations: vi.fn(),
  acks: vi.fn(),
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    query: {
      orgs: { findFirst: h.org },
      reminderConfigs: { findFirst: h.reminder },
      reminderTargets: { findMany: h.targets },
      correctionLog: { findFirst: h.correction },
      announcements: { findFirst: h.announcement },
      deliveryLog: { findMany: h.deliveries },
      ackEscalationConfigs: { findMany: h.escalations },
      announcementAcks: { findMany: h.acks },
    },
    update: vi.fn(() => ({ set: h.set })),
  })),
  orgs: {},
  deliveryLog: {},
  reminderConfigs: {},
  reminderTargets: {},
  correctionLog: {},
  announcements: {},
  ackEscalationConfigs: {},
  announcementAcks: {},
}));

import { isReadOnly, READ_ONLY_FAILED_REASON, READ_ONLY_REASON, stopForPayment } from '../lib/read-only.js';
import { processAckEscalation } from '../processors/ack-escalation.js';
import { processCorrection } from '../processors/correction.js';
import { processReminder } from '../processors/reminder.js';

const past = new Date(Date.now() - 3600_000);
const future = new Date(Date.now() + 3600_000);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  h.set.mockReturnValue({ where: vi.fn().mockResolvedValue([]) });
});

describe('isReadOnly', () => {
  it('is read-only once the time has passed, and not before, and not when it was never set', () => {
    expect(isReadOnly(past)).toBe(true);
    expect(isReadOnly(future)).toBe(false);
    expect(isReadOnly(null)).toBe(false);
    expect(isReadOnly(undefined)).toBe(false);
  });
});

describe('stopForPayment', () => {
  it('holds a scheduled send so it goes out when payment clears, and fails any other with the reason', async () => {
    const { createDb } = await import('../db/index.js');
    const db = createDb('x');
    await stopForPayment(db, { announcementId: 'a', hold: true });
    expect(h.set).toHaveBeenLastCalledWith({ status: 'held', error: READ_ONLY_REASON });
    await stopForPayment(db, { announcementId: 'a', channelId: 'c', hold: false });
    expect(h.set).toHaveBeenLastCalledWith({ status: 'failed', error: READ_ONLY_FAILED_REASON });
  });
});

describe('a read-only organisation', () => {
  it('sends no reminder, on any channel, and keeps the reminder active for the next run', async () => {
    h.reminder.mockResolvedValue({ id: 'r1', orgId: 'org-1', status: 'active' });
    h.org.mockResolvedValue({ readOnlyAt: past });
    await processReminder({ reminderId: 'r1' });
    expect(h.targets).not.toHaveBeenCalled();
    expect(h.set).not.toHaveBeenCalled();
  });

  it('still sends the reminder of an organisation that is not read-only', async () => {
    h.reminder.mockResolvedValue({ id: 'r1', orgId: 'org-1', status: 'active', deadlineAt: null, maxSends: 3 });
    h.org.mockResolvedValue({ readOnlyAt: null });
    h.targets.mockResolvedValue([]);
    await processReminder({ reminderId: 'r1' });
    expect(h.targets).toHaveBeenCalled();
  });

  it('sends no correction', async () => {
    h.correction.mockResolvedValue({ id: 'c1', announcementId: 'a1' });
    h.announcement.mockResolvedValue({ id: 'a1', orgId: 'org-1' });
    h.org.mockResolvedValue({ readOnlyAt: past });
    await expect(processCorrection({ correctionId: 'c1' })).rejects.toThrow(READ_ONLY_FAILED_REASON);
    expect(h.deliveries).not.toHaveBeenCalled();
    expect(h.set).toHaveBeenCalledWith({ status: 'failed' });
  });

  it('fires no escalation, so it can fire after payment clears', async () => {
    h.escalations.mockResolvedValue([{ id: 'e1', announcementId: 'a1', delayHours: 0, contacts: [] }]);
    h.announcement.mockResolvedValue({ id: 'a1', orgId: 'org-1', title: 'T', ackDeadlineAt: past });
    h.org.mockResolvedValue({ readOnlyAt: past });
    await processAckEscalation();
    expect(h.acks).not.toHaveBeenCalled();
    expect(h.set).not.toHaveBeenCalled();
  });
});
