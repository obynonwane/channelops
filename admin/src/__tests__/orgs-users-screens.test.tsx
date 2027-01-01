import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { adminFetch } = vi.hoisted(() => ({ adminFetch: vi.fn() }));
vi.mock('@/lib/admin-fetch', () => ({ adminFetch, isSuperAdmin: () => true }));

import OrgsPage from '../app/orgs/page';
import UsersPage from '../app/users/page';

const ORG = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'acme',
  name: 'Acme Logistics',
  plan: 'trial',
  trialEndsAt: '2027-01-15T00:00:00Z',
  trialPausedAt: null,
  trialPausedReason: null,
  emergencyStopActive: false,
  suspendedAt: null,
  suspendedReason: null,
  createdAt: '2027-01-01T00:00:00Z',
};

function answer(path: string) {
  if (path.startsWith('/admin/orgs?') || path === '/admin/orgs') return { orgs: [ORG], total: 1, nextCursor: null };
  if (path === `/admin/orgs/${ORG.id}`) return { org: ORG, memberCount: 3 };
  if (path.endsWith('/trial')) return { events: [], daysRemaining: 14 };
  if (path.endsWith('/email-sending')) return { state: 'unused' };
  if (path.startsWith('/admin/users')) return { users: [], total: 0, nextCursor: null };
  return {};
}

beforeEach(() => {
  adminFetch.mockReset();
  adminFetch.mockImplementation((path: string) => Promise.resolve(answer(path)));
});

describe('organisations and users screens', () => {
  it('lists organisations with a plan and a status, and opens one', async () => {
    render(<OrgsPage />);
    expect(await screen.findByText('Acme Logistics')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Acme Logistics'));
    expect(await screen.findByRole('tab', { name: 'Overview' })).toBeInTheDocument();
    expect(await screen.findByText('Email sending')).toBeInTheDocument();
  });

  it('asks for a reason before pausing a trial, as a text area', async () => {
    render(<OrgsPage />);
    await userEvent.click(await screen.findByText('Acme Logistics'));
    await userEvent.click(await screen.findByRole('tab', { name: 'Trial' }));
    expect(await screen.findByText('14 days left')).toBeInTheDocument();
    const reason = screen.getByLabelText(/Reason for pausing/);
    expect(reason.tagName).toBe('TEXTAREA');
    const pause = screen.getByRole('button', { name: 'Pause trial' });
    expect(pause).toBeDisabled();
    await userEvent.type(reason, 'Waiting on approval');
    await userEvent.click(pause);
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        `/admin/orgs/${ORG.id}/trial/pause`,
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });

  it('explains an empty user search', async () => {
    render(<UsersPage />);
    expect(await screen.findByText('No users yet')).toBeInTheDocument();
  });
});
