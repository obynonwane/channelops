import { describe, it, expect, vi, afterEach } from 'vitest';
import { twoFactor } from '../lib/api';

function answer(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, statusText: 'x', json: async () => body }));
}

afterEach(() => vi.unstubAllGlobals());

describe('errors from the two-factor calls', () => {
  it('shows the sentence the auth service sends, not an HTTP code', async () => {
    answer(400, { code: 'INVALID_CODE', message: 'Invalid code' });
    await expect(twoFactor.verify('000000')).rejects.toThrow('Invalid code');
  });

  it('sends a signed-in member who must set up two-factor to the setup page', async () => {
    const location = { pathname: '/dashboard', href: '' };
    vi.stubGlobal('window', { location });
    answer(403, { error: 'Set up two-factor sign-in to continue.', code: 'two_factor_setup_required' });
    void twoFactor.disable('pw');
    await new Promise((r) => setTimeout(r, 10));
    expect(location.href).toBe('/two-factor-setup');
  });
});
