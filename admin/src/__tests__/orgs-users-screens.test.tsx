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
  trialEndsAt: '2099-01-15T00:00:00Z',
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

  it('asks for a reason before pausing a trial, as a single line', async () => {
    render(<OrgsPage />);
    await userEvent.click(await screen.findByText('Acme Logistics'));
    await userEvent.click(await screen.findByRole('tab', { name: 'Trial' }));
    expect(await screen.findByText('14 days left')).toBeInTheDocument();
    const reason = screen.getByLabelText(/Reason for pausing/);
    expect(reason.tagName).toBe('INPUT');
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

  it('suspends an organisation with a reason and shows it in the list', async () => {
    vi.stubGlobal('confirm', () => true);
    adminFetch.mockImplementation((path: string, init?: { method?: string }) =>
      Promise.resolve(
        path.endsWith('/suspend') && init?.method === 'POST'
          ? { org: { ...ORG, suspendedAt: '2027-01-02T00:00:00Z', suspendedReason: 'Abuse' } }
          : answer(path),
      ),
    );
    render(<OrgsPage />);
    await userEvent.click(await screen.findByText('Acme Logistics'));
    const suspend = await screen.findByRole('button', { name: 'Suspend organisation' });
    expect(suspend).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Reason for suspension/), 'Abuse');
    await userEvent.click(suspend);
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        `/admin/orgs/${ORG.id}/suspend`,
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: 'Abuse' }) }),
      ),
    );
    expect((await screen.findAllByText('Suspended')).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it('saves a plan change with the reason', async () => {
    render(<OrgsPage />);
    await userEvent.click(await screen.findByText('Acme Logistics'));
    await userEvent.selectOptions(await screen.findByLabelText('Change plan to'), 'seat');
    await userEvent.type(screen.getByLabelText(/Reason \(optional/), 'Upgraded');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        `/admin/orgs/${ORG.id}`,
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ plan: 'seat', reason: 'Upgraded' }) }),
      ),
    );
  });

  it('shows the error, not an empty list, when the flags or trial cannot be read', async () => {
    adminFetch.mockImplementation((path: string) =>
      path.includes('/feature-flags') || path.endsWith('/trial')
        ? Promise.reject(new Error('Server down'))
        : Promise.resolve(answer(path)),
    );
    render(<OrgsPage />);
    await userEvent.click(await screen.findByText('Acme Logistics'));
    await userEvent.click(await screen.findByRole('tab', { name: 'Trial' }));
    expect(await screen.findByText(/Server down/)).toBeInTheDocument();
    expect(screen.queryByText('Nothing has happened to this trial yet')).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Feature flags' }));
    expect(await screen.findByText(/Server down/)).toBeInTheDocument();
    expect(screen.queryByText('No feature flags are set up yet')).toBeNull();
  });

  it('keeps the delete form open when queueing fails', async () => {
    adminFetch.mockImplementation((path: string) =>
      path.endsWith('/delete') ? Promise.reject(new Error('Try again later')) : Promise.resolve(answer(path)),
    );
    render(<OrgsPage />);
    await userEvent.click(await screen.findByText('Acme Logistics'));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete organisation…' }));
    await userEvent.type(screen.getByLabelText(/Type Acme Logistics to confirm/), 'Acme Logistics');
    const reasons = screen.getAllByLabelText(/^(Reason|Why are you)/);
    await userEvent.type(reasons[reasons.length - 1]!, 'Customer left');
    await userEvent.click(screen.getByRole('button', { name: 'Queue deletion' }));
    expect(await screen.findByText(/Try again later/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});
