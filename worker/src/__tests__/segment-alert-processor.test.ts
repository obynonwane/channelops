import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEmailSend = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { id: 'email-id' }, error: null }));
const MockResend = vi.hoisted(() => vi.fn().mockImplementation(function () {
  return { emails: { send: mockEmailSend } };
}));

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(),
  partnerSegments: {},
  partnerSegmentMembers: {},
  partners: {},
  spaces: {},
}));

vi.mock('resend', () => ({
  Resend: MockResend,
}));

import { processSegmentAlerts } from '../processors/segment-alert.js';
import { createDb } from '../db/index.js';

function makeSelectChain(result: unknown[]) {
  const chain = {
    from: vi.fn(),
    where: vi.fn().mockResolvedValue(result),
    groupBy: vi.fn(),
    orderBy: vi.fn().mockResolvedValue(result),
    limit: vi.fn().mockResolvedValue(result),
  };
  chain.from.mockReturnValue(chain);
  chain.groupBy.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}

function makeDeleteChain() {
  return { where: vi.fn().mockResolvedValue(undefined) };
}

function makeInsertChain() {
  const chain = {
    values: vi.fn(),
    onConflictDoNothing: vi.fn().mockResolvedValue([]),
  };
  chain.values.mockReturnValue(chain);
  return chain;
}

const mockDb = {
  select: vi.fn(),
  delete: vi.fn(),
  insert: vi.fn(),
  query: {
    spaces: { findFirst: vi.fn() },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createDb).mockReturnValue(mockDb as unknown as ReturnType<typeof createDb>);
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/test');
  mockDb.delete.mockReturnValue(makeDeleteChain());
  mockDb.insert.mockReturnValue(makeInsertChain());
});

const makeSegment = (overrides: Record<string, unknown> = {}) => ({
  id: 'seg-1',
  name: 'Test Segment',
  spaceId: 'space-1',
  rules: [],
  alertOnJoin: true,
  alertDestination: { type: 'email', email: 'admin@example.com' },
  ...overrides,
});

describe('processSegmentAlerts', () => {
  it('returns early when no alert segments exist', async () => {
    mockDb.select.mockReturnValueOnce(makeSelectChain([]));
    await expect(processSegmentAlerts()).resolves.toBeUndefined();
    expect(mockDb.select).toHaveBeenCalledTimes(1);
  });

  it('sends email alert when new partners join', async () => {
    const segment = makeSegment();
    const partner1 = { id: 'p-1', engagementStatus: 'active', name: 'Partner A', meta: {} };
    const partner2 = { id: 'p-2', engagementStatus: 'active', name: 'Partner B', meta: {} };
    const storedMember = { partnerId: 'p-1' };

    mockDb.select
      .mockReturnValueOnce(makeSelectChain([segment]))      // partnerSegments
      .mockReturnValueOnce(makeSelectChain([partner1, partner2])) // all partners
      .mockReturnValueOnce(makeSelectChain([storedMember]));     // stored members
    mockDb.query.spaces.findFirst.mockResolvedValue({ id: 'space-1', orgId: 'org-1' });

    await processSegmentAlerts();

    expect(mockEmailSend).toHaveBeenCalledTimes(1);
    const callArg = mockEmailSend.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(callArg.to).toBe('admin@example.com');
    expect(callArg.subject).toContain('Test Segment');
  });

  it('does not send email when no new partners join', async () => {
    const segment = makeSegment();
    const partner1 = { id: 'p-1', engagementStatus: 'active', name: 'Partner A', meta: {} };
    const storedMember = { partnerId: 'p-1' };

    mockDb.select
      .mockReturnValueOnce(makeSelectChain([segment]))
      .mockReturnValueOnce(makeSelectChain([partner1]))
      .mockReturnValueOnce(makeSelectChain([storedMember]));
    mockDb.query.spaces.findFirst.mockResolvedValue({ id: 'space-1', orgId: 'org-1' });

    await processSegmentAlerts();

    expect(mockEmailSend).not.toHaveBeenCalled();
  });

  it('skips segment with no alertDestination', async () => {
    const segment = makeSegment({ alertDestination: null });
    mockDb.select.mockReturnValueOnce(makeSelectChain([segment]));

    await expect(processSegmentAlerts()).resolves.toBeUndefined();
    expect(mockDb.query.spaces.findFirst).not.toHaveBeenCalled();
  });

  it('does not throw when email send fails', async () => {
    const segment = makeSegment();
    const partner = { id: 'p-new', engagementStatus: 'active', name: 'New Partner', meta: {} };

    mockDb.select
      .mockReturnValueOnce(makeSelectChain([segment]))
      .mockReturnValueOnce(makeSelectChain([partner]))
      .mockReturnValueOnce(makeSelectChain([]));
    mockDb.query.spaces.findFirst.mockResolvedValue({ id: 'space-1', orgId: 'org-1' });
    mockEmailSend.mockRejectedValueOnce(new Error('SMTP error'));

    await expect(processSegmentAlerts()).resolves.toBeUndefined();
  });

  it('skips email and warns when RESEND_API_KEY is not set', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    const segment = makeSegment();
    const partner = { id: 'p-new', engagementStatus: 'active', name: 'New Partner', meta: {} };

    mockDb.select
      .mockReturnValueOnce(makeSelectChain([segment]))
      .mockReturnValueOnce(makeSelectChain([partner]))
      .mockReturnValueOnce(makeSelectChain([]));
    mockDb.query.spaces.findFirst.mockResolvedValue({ id: 'space-1', orgId: 'org-1' });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await processSegmentAlerts();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('RESEND_API_KEY'));
    warnSpy.mockRestore();
  });
});
