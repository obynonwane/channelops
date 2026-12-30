import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const session = vi.fn();
const me = vi.fn();
const replace = vi.fn();

vi.mock('../lib/api', () => ({
  auth: { session: (...a: unknown[]) => session(...a), me: (...a: unknown[]) => me(...a) },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), usePathname: () => '/dashboard' }));

import { AuthGuard } from '../components/AuthGuard';

function failedWith(status: number) {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

beforeEach(() => {
  vi.resetAllMocks();
  me.mockResolvedValue({ orgRole: null, spaceChosen: true });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ orgSetupComplete: true }) }),
  );
});

describe('the sign-in guard when the session check fails', () => {
  it('keeps the person in the app when the server says too many requests', async () => {
    session.mockRejectedValue(failedWith(429));
    render(<AuthGuard>app content</AuthGuard>);
    expect(await screen.findByText('app content')).toBeTruthy();
    expect(replace).not.toHaveBeenCalledWith('/sign-in');
  });

  it('keeps the person in the app when the network fails', async () => {
    session.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<AuthGuard>app content</AuthGuard>);
    expect(await screen.findByText('app content')).toBeTruthy();
    expect(replace).not.toHaveBeenCalledWith('/sign-in');
  });

  it('still sends a signed-out person to sign in', async () => {
    session.mockResolvedValue({});
    render(<AuthGuard>app content</AuthGuard>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('sends a person to sign in when the server says the session is not valid', async () => {
    session.mockRejectedValue(failedWith(401));
    render(<AuthGuard>app content</AuthGuard>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });
});
