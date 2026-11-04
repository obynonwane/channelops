/**
 * Tests that approval-escalation processor sends branded emails via sendEmail()
 * for two scenarios:
 *   1. OOO backup notification
 *   2. Escalation stuck announcement
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockSendEmail = vi.fn();
const mockFindMany = vi.fn();
const mockFindFirst = vi.fn();
const mockUpdate = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) });

vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn().mockReturnValue({
    query: {
      announcements: { findMany: mockFindMany },
      spaces:        { findFirst: mockFindFirst },
      users:         { findFirst: mockFindFirst, findMany: mockFindMany },
    },
    update: vi.fn().mockReturnValue({ set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) }),
  }),
  announcements: {},
  orgs: {},
  users: {},
  spaces: {},
}));

const NOW = new Date('2026-11-04T10:00:00Z');

describe('approval-escalation — OOO backup email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-ooo');
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => vi.useRealTimers());

  it('sends a branded OOO backup email via sendEmail (not raw fetch)', async () => {
    // announcement pending approval
    mockFindMany.mockResolvedValueOnce([
      { id: 'ann1', spaceId: 'sp1', orgId: 'org1', approvedBy: null },
    ]);
    // space with designated approver
    mockFindFirst.mockResolvedValueOnce({ approvalDesignated: 'user-designated' });
    // designated user is OOO with a backup
    mockFindFirst.mockResolvedValueOnce({
      id: 'user-designated',
      approvalUnavailableUntil: new Date(NOW.getTime() + 3_600_000), // 1h in future = OOO
      approvalBackupUserId: 'user-backup',
    });
    // backup user details
    mockFindFirst.mockResolvedValueOnce({ email: 'backup@acme.com', name: 'Carol' });
    // no stuck announcements for the second loop
    mockFindMany.mockResolvedValueOnce([]);

    const { processApprovalEscalations } = await import('../processors/approval-escalation.js');
    await processApprovalEscalations();

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.to).toBe('backup@acme.com');
    expect(call.subject).toContain('OOO');
    expect(call.html).toContain('<!DOCTYPE html>');
    expect(call.html).toContain('#C84000');
    expect(call.html).toContain('Carol');
    expect(call.html).toContain('ann1');
  });

  it('does not use raw fetch for the OOO email', async () => {
    const globalFetch = vi.fn();
    vi.stubGlobal('fetch', globalFetch);

    mockFindMany.mockResolvedValueOnce([
      { id: 'ann1', spaceId: 'sp1', orgId: 'org1', approvedBy: null },
    ]);
    mockFindFirst.mockResolvedValueOnce({ approvalDesignated: 'user-des' });
    mockFindFirst.mockResolvedValueOnce({
      id: 'user-des',
      approvalUnavailableUntil: new Date(NOW.getTime() + 3_600_000),
      approvalBackupUserId: 'user-backup',
    });
    mockFindFirst.mockResolvedValueOnce({ email: 'backup@acme.com', name: 'Carol' });
    mockFindMany.mockResolvedValueOnce([]);

    const { processApprovalEscalations } = await import('../processors/approval-escalation.js');
    await processApprovalEscalations();

    expect(globalFetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('approval-escalation — escalation stuck email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-escalate');
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => vi.useRealTimers());

  it('sends branded escalation emails via sendEmail for all admins', async () => {
    // no OOO announcements
    mockFindMany.mockResolvedValueOnce([]);
    // one stuck announcement past its timeout
    const twoHoursAgo = new Date(NOW.getTime() - 2 * 3_600_000);
    mockFindMany.mockResolvedValueOnce([{
      id: 'ann2',
      orgId: 'org1',
      title: 'Q4 Update',
      createdBy: 'user1',
      updatedAt: twoHoursAgo,
      escalationTimeoutHours: 1,
      escalationAction: 'escalate',
    }]);
    // org admins to notify
    mockFindMany.mockResolvedValueOnce([
      { email: 'admin1@co.com', name: 'Alice', orgRole: 'org_admin' },
      { email: 'admin2@co.com', name: 'Bob',   orgRole: 'org_owner' },
    ]);

    const { processApprovalEscalations } = await import('../processors/approval-escalation.js');
    await processApprovalEscalations();

    expect(mockSendEmail).toHaveBeenCalledTimes(2);
    for (const [call] of mockSendEmail.mock.calls) {
      expect(call.html).toContain('<!DOCTYPE html>');
      expect(call.html).toContain('#C84000');
      expect(call.html).toContain('Q4 Update');
      expect(call.subject).toContain('stuck');
      expect(call.html).toContain('ann2');
    }
  });
});
