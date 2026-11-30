/**
 * Tests that owner-succession processor sends a branded email via sendEmail()
 * — not the Resend SDK directly.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSendEmail = vi.fn();

vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));

// owner-succession.ts uses two Drizzle select chains:
// 1. .select().from(users).innerJoin(orgs, ...).where(...)          → inactiveOwners[]
// 2. .select().from(users).where(...).orderBy(...).limit(1)         → admins[]
//
// db.select({...}) returns { from }. We mockReturnValueOnce per call.

function inactiveOwnerSelectChain(result: unknown[]) {
  const where = vi.fn().mockResolvedValue(result);
  const innerJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ innerJoin, where: vi.fn() });
  return { from };
}

function adminSelectChain(result: unknown[]) {
  const limit = vi.fn().mockResolvedValue(result);
  const orderBy = vi.fn().mockReturnValue({ limit });
  const where = vi.fn().mockReturnValue({ orderBy });
  const from = vi.fn().mockReturnValue({ where });
  return { from };
}

const mockSelect = vi.fn();

vi.mock('../db/index.js', () => ({
  createDb: vi.fn().mockReturnValue({ select: mockSelect }),
  users: {},
  orgs: {},
}));

vi.mock('resend', () => ({
  Resend: vi.fn().mockReturnValue({ emails: { send: vi.fn() } }),
}));

const NOW = new Date('2026-11-04T10:00:00Z');
const NINE_DAYS_AGO = new Date(NOW.getTime() - 9 * 24 * 3_600_000);

describe('processOwnerSuccession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-succession');
  });

  it('sends a branded email via sendEmail (not Resend SDK) when owner is inactive', async () => {
    const inactiveOwner = {
      userId: 'owner1',
      userEmail: 'owner@acme.com',
      userName: 'Old Owner',
      orgId: 'org1',
      orgName: 'Acme Corp',
      lastLogin: NINE_DAYS_AGO,
    };
    const admin = { id: 'admin1', email: 'admin@acme.com', name: 'Eve' };

    mockSelect
      .mockReturnValueOnce(inactiveOwnerSelectChain([inactiveOwner]))
      .mockReturnValueOnce(adminSelectChain([admin]));

    const { processOwnerSuccession } = await import('../processors/owner-succession.js');
    await processOwnerSuccession();

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const call = mockSendEmail.mock.calls[0]![0];
    expect(call.to).toBe('admin@acme.com');
    expect(call.subject).toContain('inactive');
    expect(call.html).toContain('<!DOCTYPE html>');
    expect(call.html).toContain('#C84000');
    expect(call.html).toContain('owner@acme.com');
  });

  it('does not use the Resend SDK directly', async () => {
    // Owner query returns empty → no email, no Resend SDK usage
    mockSelect.mockReturnValueOnce(inactiveOwnerSelectChain([]));

    const { processOwnerSuccession } = await import('../processors/owner-succession.js');
    await processOwnerSuccession();

    const { Resend } = await import('resend');
    expect((Resend as ReturnType<typeof vi.fn>).mock.calls.length).toBe(0);
  });

  it('does not throw when sendEmail rejects', async () => {
    mockSendEmail.mockRejectedValueOnce(new Error('SMTP timeout'));

    const inactiveOwner = {
      userId: 'owner1',
      userEmail: 'owner@acme.com',
      userName: 'Owner',
      orgId: 'org1',
      orgName: 'Org',
      lastLogin: NINE_DAYS_AGO,
    };
    const admin = { id: 'adm1', email: 'adm@co.com', name: 'Admin' };

    mockSelect
      .mockReturnValueOnce(inactiveOwnerSelectChain([inactiveOwner]))
      .mockReturnValueOnce(adminSelectChain([admin]));

    const { processOwnerSuccession } = await import('../processors/owner-succession.js');
    await expect(processOwnerSuccession()).resolves.not.toThrow();
  });
});
