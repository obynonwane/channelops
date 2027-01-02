import { describe, it, expect, vi, afterEach } from 'vitest';
import { defaultAppName } from '../lib/app-name';

afterEach(() => vi.unstubAllEnvs());

describe('defaultAppName', () => {
  it('is Sako when nothing is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_NAME', '');
    delete process.env['NEXT_PUBLIC_APP_NAME'];
    expect(defaultAppName()).toBe('Sako');
  });

  it('uses the configured name', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_NAME', 'Acme Comms');
    expect(defaultAppName()).toBe('Acme Comms');
  });
});
