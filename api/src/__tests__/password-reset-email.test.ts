/**
 * Tests that the Better Auth password-reset hook sends email via sendEmail()
 * (not raw fetch) and uses the branded passwordResetEmail template.
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// ─── Hoist a mutable ref before any mock factory runs ─────────────────────────
type ResetFn = (opts: { user: { name: string; email: string }; url: string }) => Promise<void>;

const { capturedRef } = vi.hoisted(() => ({
  capturedRef: { current: undefined as ResetFn | undefined },
}));

// ─── Single mock for better-auth — captures sendResetPassword callback ─────────
vi.mock('better-auth', () => ({
  betterAuth: vi.fn().mockImplementation((config: Record<string, unknown>) => {
    const ep = config['emailAndPassword'] as Record<string, unknown> | undefined;
    capturedRef.current = ep?.['sendResetPassword'] as ResetFn | undefined;
    return { handler: vi.fn(), api: {} };
  }),
}));

vi.mock('better-auth/adapters/drizzle', () => ({
  drizzleAdapter: vi.fn().mockReturnValue({}),
}));
vi.mock('better-auth/plugins', () => ({
  twoFactor: vi.fn().mockReturnValue({}),
}));

vi.mock('../database.js', () => ({
  getDb: vi.fn().mockReturnValue({}),
}));

vi.mock('../db/index.js', () => ({
  orgs: {},
  users: {},
  spaces: {},
  spaceMembers: {},
  baUser: {},
  baSession: {},
  baAccount: {},
  baVerification: {},
  baTwoFactor: {},
}));

vi.mock('../db/lib/system-settings.js', () => ({
  getSystemSetting: vi.fn().mockResolvedValue('14'),
  // auth.ts also reads the platform name and logo when it builds emails
  getAppName: vi.fn().mockResolvedValue('ChannelOps'),
  getLogoUrl: vi.fn().mockResolvedValue(''),
}));

const mockSendEmail = vi.fn().mockResolvedValue('msg-id');
vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));

describe('password-reset email via auth.ts', () => {
  beforeAll(async () => {
    // betterAuth() is called lazily inside getAuth(). Stub the env, import the
    // module, and call getAuth() so the factory runs and capturedRef.current is set.
    vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-32-chars-long-enough');
    const { getAuth } = await import('../auth.js');
    getAuth(); // triggers makeAuth() → betterAuth(config) → mock factory captures callback
  });

  afterAll(() => vi.unstubAllEnvs());

  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue('msg-id');
  });

  it('registers a sendResetPassword callback', () => {
    expect(capturedRef.current).toBeDefined();
  });

  it('calls sendEmail (not raw fetch) when reset is triggered', async () => {
    expect(capturedRef.current).toBeDefined();
    await capturedRef.current!({
      user: { name: 'Ada', email: 'ada@example.com' },
      url: 'https://app.channelops.io/reset?token=abc',
    });

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const { to, subject, html, text } = mockSendEmail.mock.calls[0]![0];
    expect(to).toBe('ada@example.com');
    expect(subject).toContain('password');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('#C84000');
    expect(html).toContain('https://app.channelops.io/reset?token=abc');
    expect(text).toContain('https://app.channelops.io/reset?token=abc');
  });

  it('addresses the user by name in the HTML', async () => {
    expect(capturedRef.current).toBeDefined();
    await capturedRef.current!({
      user: { name: 'Lovelace', email: 'x@y.com' },
      url: 'https://reset.example.com',
    });

    expect(mockSendEmail.mock.calls[0]![0].html).toContain('Lovelace');
  });

  it('does NOT call raw fetch for the reset email', async () => {
    const globalFetch = vi.fn();
    vi.stubGlobal('fetch', globalFetch);

    expect(capturedRef.current).toBeDefined();
    await capturedRef.current!({
      user: { name: 'Ada', email: 'ada@example.com' },
      url: 'https://reset.example.com',
    });

    expect(globalFetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does not throw when sendEmail rejects (error is caught)', async () => {
    mockSendEmail.mockRejectedValueOnce(new Error('SMTP error'));
    expect(capturedRef.current).toBeDefined();
    await expect(
      capturedRef.current!({ user: { name: 'Ada', email: 'x@y.com' }, url: 'https://x' }),
    ).resolves.not.toThrow();
  });
});
