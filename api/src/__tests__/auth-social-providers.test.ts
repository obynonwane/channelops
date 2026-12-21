import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../database.js', () => ({ getDb: () => ({}) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function providers(): Promise<Record<string, unknown>> {
  const { getAuth } = await import('../auth.js');
  return (getAuth().options.socialProviders ?? {}) as Record<string, unknown>;
}

describe('social sign-in providers', () => {
  it('offers Google when its credentials are set', async () => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-1');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'google-id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'google-secret');
    expect(Object.keys(await providers())).toEqual(['google']);
  });

  it('does not offer Microsoft even when its credentials are set', async () => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-test-secret-test-secret-1');
    vi.stubEnv('MICROSOFT_CLIENT_ID', 'ms-id');
    vi.stubEnv('MICROSOFT_CLIENT_SECRET', 'ms-secret');
    expect(Object.keys(await providers())).not.toContain('microsoftEntraId');
  });
});
