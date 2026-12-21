import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const session = vi.fn();
const me = vi.fn();
const replace = vi.fn();
const router = { replace };
let pathname = '/dashboard';

vi.mock('../lib/api', () => ({
  auth: { session: (...a: unknown[]) => session(...a), me: (...a: unknown[]) => me(...a) },
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => pathname }));

import { AuthGuard } from '../components/AuthGuard';

beforeEach(() => {
  vi.resetAllMocks();
  pathname = '/dashboard';
  session.mockResolvedValue({ user: { id: 'u1', name: 'Sam', email: 's@example.com' } });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ orgSetupComplete: true }) }),
  );
});

describe('the first-sign-in guard', () => {
  it('sends a person who has not chosen a Space to the choice page', async () => {
    me.mockResolvedValue({ orgRole: null, spaceChosen: false });
    render(<AuthGuard>app content</AuthGuard>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/choose-space'));
    expect(screen.queryByText('app content')).toBeNull();
  });

  it('lets a person who has chosen through', async () => {
    me.mockResolvedValue({ orgRole: null, spaceChosen: true });
    render(<AuthGuard>app content</AuthGuard>);
    expect(await screen.findByText('app content')).toBeTruthy();
    expect(replace).not.toHaveBeenCalledWith('/choose-space');
  });

  it('asks for the organisation set-up before the choice', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ orgSetupComplete: false }) }),
    );
    me.mockResolvedValue({ orgRole: null, spaceChosen: false });
    render(<AuthGuard>app content</AuthGuard>);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/setup'));
    expect(replace).not.toHaveBeenCalledWith('/choose-space');
  });

  it('does not block the app when the check itself fails', async () => {
    me.mockRejectedValue(new Error('offline'));
    render(<AuthGuard>app content</AuthGuard>);
    expect(await screen.findByText('app content')).toBeTruthy();
  });

  it('checks the choice once, not on every click inside the app', async () => {
    me.mockResolvedValue({ orgRole: null, spaceChosen: true });
    const { rerender } = render(<AuthGuard>app content</AuthGuard>);
    await screen.findByText('app content');
    pathname = '/channels';
    rerender(<AuthGuard>app content</AuthGuard>);
    await waitFor(() => expect(session).toHaveBeenCalled());
    expect(me).toHaveBeenCalledTimes(1);
  });
});
