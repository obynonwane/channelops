import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── hoisted mocks — must be available before vi.mock factories run ─────────────

const mockResendSend = vi.hoisted(() => vi.fn().mockResolvedValue({ id: 'email-id' }));

vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function MockResend() {
    return { emails: { send: mockResendSend } };
  }),
}));

// ── mock DB ───────────────────────────────────────────────────────────────────

const mockDb = {
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn(),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockReturnThis(),
  onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
  delete: vi.fn().mockReturnThis(),
  query: {
    spaces: { findFirst: vi.fn() },
  },
};

const createDb = vi.fn().mockReturnValue(mockDb);

vi.mock('../db/index.js', () => ({
  createDb,
  partnerSegments: { alertOnJoin: 'alertOnJoin', id: 'id', spaceId: 'spaceId', name: 'name', rules: 'rules', alertDestination: 'alertDestination' },
  partnerSegmentMembers: { segmentId: 'segmentId', partnerId: 'partnerId', id: 'id' },
  partners: { orgId: 'orgId', id: 'id', engagementStatus: 'engagementStatus', name: 'name', meta: 'meta' },
  spaces: { id: 'id', orgId: 'orgId' },
}));

// ── env setup ─────────────────────────────────────────────────────────────────

process.env['DATABASE_URL'] = 'postgresql://test:test@localhost/test';
process.env['RESEND_API_KEY'] = 're_test_key';
process.env['EMAIL_FROM'] = 'noreply@channelops.io';

// ── fixtures ──────────────────────────────────────────────────────────────────

const mockSegment = {
  id: 'seg-1',
  name: 'Active Partners',
  spaceId: 'space-1',
  orgId: 'org-1',
  alertOnJoin: true,
  alertDestination: { type: 'email', email: 'admin@example.com' },
  rules: [{ field: 'engagement_status', op: 'eq', value: 'active' }],
};

const mockPartner = { id: 'partner-1', name: 'Acme', engagementStatus: 'active', meta: {} };
const mockPartner2 = { id: 'partner-2', name: 'Beta Co', engagementStatus: 'active', meta: {} };

// ── tests ─────────────────────────────────────────────────────────────────────

describe('processSegmentAlerts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Restore chain-returning behavior after clearAllMocks resets implementations
    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.insert.mockReturnThis();
    mockDb.values.mockReturnThis();
    mockDb.delete.mockReturnThis();
    mockDb.onConflictDoNothing.mockResolvedValue(undefined);
    createDb.mockReturnValue(mockDb);
    process.env['RESEND_API_KEY'] = 're_test_key';
  });

  it('does nothing when no alert-enabled segments exist', async () => {
    mockDb.where.mockResolvedValueOnce([]);
    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await processSegmentAlerts();
    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it('detects new members and sends an email alert', async () => {
    mockDb.where
      .mockResolvedValueOnce([mockSegment])
      .mockResolvedValueOnce([mockPartner, mockPartner2])
      .mockResolvedValueOnce([]);
    mockDb.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });

    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await processSegmentAlerts();

    expect(mockResendSend).toHaveBeenCalledOnce();
    expect(mockResendSend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'admin@example.com',
        subject: expect.stringContaining('Active Partners'),
      }),
    );
  });

  it('removes leavers from membership table', async () => {
    mockDb.where
      .mockResolvedValueOnce([mockSegment])
      .mockResolvedValueOnce([mockPartner])
      .mockResolvedValueOnce([{ partnerId: 'partner-1' }, { partnerId: 'partner-2' }]);
    mockDb.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });

    const leaverDeleteWhere = vi.fn().mockResolvedValueOnce(undefined);
    mockDb.delete.mockReturnValueOnce({ where: leaverDeleteWhere });

    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await processSegmentAlerts();

    expect(leaverDeleteWhere).toHaveBeenCalled();
    // partner-1 was already stored, no new joiners → no email
    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it('skips email when RESEND_API_KEY is not set', async () => {
    process.env['RESEND_API_KEY'] = '';

    mockDb.where
      .mockResolvedValueOnce([mockSegment])
      .mockResolvedValueOnce([mockPartner])
      .mockResolvedValueOnce([]);
    mockDb.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });

    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await processSegmentAlerts();

    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it('skips segments with no alertDestination', async () => {
    const segNoDestination = { ...mockSegment, alertDestination: null };
    mockDb.where.mockResolvedValueOnce([segNoDestination]);

    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await processSegmentAlerts();

    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it('logs and skips non-email destination types without throwing', async () => {
    const segChannelDest = { ...mockSegment, alertDestination: { type: 'channel', channelId: 'ch-1' } };

    mockDb.where
      .mockResolvedValueOnce([segChannelDest])
      .mockResolvedValueOnce([mockPartner])
      .mockResolvedValueOnce([]);
    mockDb.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });

    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await processSegmentAlerts();

    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it('continues processing remaining segments when one segment throws', async () => {
    const seg2 = { ...mockSegment, id: 'seg-2', name: 'VIP Partners' };
    mockDb.where.mockResolvedValueOnce([mockSegment, seg2]);

    // First segment: space lookup throws
    mockDb.query.spaces.findFirst
      .mockRejectedValueOnce(new Error('DB failure'))
      .mockResolvedValueOnce({ id: 'space-1', orgId: 'org-1' });

    // Second segment processing
    mockDb.where
      .mockResolvedValueOnce([mockPartner])
      .mockResolvedValueOnce([]);

    const { processSegmentAlerts } = await import('../processors/segment-alert.js');
    await expect(processSegmentAlerts()).resolves.toBeUndefined();
    expect(mockResendSend).toHaveBeenCalledOnce();
  });
});
