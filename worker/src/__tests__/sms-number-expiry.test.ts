import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockSelect, mockUpdate } = vi.hoisted(() => {
  const mockSelect = vi.fn();
  const mockUpdate = vi.fn();
  return { mockSelect, mockUpdate };
});

vi.mock('../db/index.js', () => ({
  createDb: vi.fn(() => ({
    select: mockSelect,
    update: mockUpdate,
  })),
  smsNumbers: { status: 'status', expiresAt: 'expires_at', id: 'id' },
}));

import { processSmsNumberExpiry } from '../processors/sms-number-expiry.js';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  vi.stubEnv('TWILIO_ACCOUNT_SID', 'ACtest');
  vi.stubEnv('TWILIO_AUTH_TOKEN', 'tokentest');
});

describe('processSmsNumberExpiry', () => {
  it('does nothing when no expired numbers', async () => {
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    });

    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    await processSmsNumberExpiry();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('calls Twilio DELETE and marks number released for one expired number', async () => {
    const expiredNum = {
      id: 'num-1',
      orgId: 'org-1',
      phoneNumber: '+14155550100',
      twilioNumberSid: 'PNabc',
      status: 'active',
      expiresAt: new Date('2026-10-01T00:00:00Z'),
    };

    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([expiredNum]),
      }),
    });

    mockUpdate.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    });

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', mockFetch);

    await processSmsNumberExpiry();

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('PNabc'),
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(mockUpdate).toHaveBeenCalledOnce();
  });

  it('logs error and skips db update when Twilio DELETE fails', async () => {
    const expiredNum = {
      id: 'num-2',
      orgId: 'org-2',
      phoneNumber: '+14155550101',
      twilioNumberSid: 'PNxyz',
      status: 'active',
      expiresAt: new Date('2026-10-01T00:00:00Z'),
    };

    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([expiredNum]),
      }),
    });

    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal('fetch', mockFetch);

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await processSmsNumberExpiry();

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('PNxyz'));

    consoleSpy.mockRestore();
  });

  it('processes multiple expired numbers, updating db for each success', async () => {
    const nums = [
      {
        id: 'num-a',
        orgId: 'org-a',
        phoneNumber: '+14155550110',
        twilioNumberSid: 'PNa1',
        status: 'active',
        expiresAt: new Date('2026-10-01'),
      },
      {
        id: 'num-b',
        orgId: 'org-b',
        phoneNumber: '+14155550111',
        twilioNumberSid: 'PNb2',
        status: 'active',
        expiresAt: new Date('2026-10-01'),
      },
    ];

    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(nums),
      }),
    });

    mockUpdate.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    });

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', mockFetch);

    await processSmsNumberExpiry();

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it('skips db update when fetch throws, continues to next number', async () => {
    const nums = [
      {
        id: 'num-3',
        orgId: 'org-3',
        phoneNumber: '+14155550102',
        twilioNumberSid: 'PNerr',
        status: 'active',
        expiresAt: new Date('2026-10-01'),
      },
      {
        id: 'num-4',
        orgId: 'org-4',
        phoneNumber: '+14155550103',
        twilioNumberSid: 'PNok',
        status: 'active',
        expiresAt: new Date('2026-10-01'),
      },
    ];

    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(nums),
      }),
    });

    mockUpdate.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    });

    const mockFetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({ ok: true, status: 204 });
    vi.stubGlobal('fetch', mockFetch);

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await processSmsNumberExpiry();

    expect(mockFetch).toHaveBeenCalledTimes(2);
    // Only the second number (PNok) should trigger a db update
    expect(mockUpdate).toHaveBeenCalledOnce();
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('PNerr'), expect.anything());

    consoleSpy.mockRestore();
  });
});
