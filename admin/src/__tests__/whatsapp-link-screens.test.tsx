import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { adminFetch } = vi.hoisted(() => ({ adminFetch: vi.fn() }));
vi.mock('@/lib/admin-fetch', () => ({ adminFetch, isSuperAdmin: () => true }));

import NumbersPage from '../app/whatsapp-link/page';
import SettingsPage from '../app/whatsapp-link/settings/page';

const NUMBER = {
  id: '11111111-1111-4111-8111-111111111111',
  orgId: '22222222-2222-4222-8222-222222222222',
  orgName: 'Acme Logistics',
  linkedNumber: '+234 800 000 0000',
  status: 'active',
  sentToday: 7,
  breakerOpen: false,
  lastSeenAt: null,
  hasProxy: false,
  warmingUp: false,
};

const SETTINGS = {
  enabledGlobal: false,
  settings: [
    {
      name: 'default_daily_cap',
      kind: 'int',
      group: 'Volume',
      label: 'Messages a day for each number',
      hint: '',
      fallback: '50',
      value: '50',
    },
    {
      name: 'typing_enabled',
      kind: 'bool',
      group: 'Pace',
      label: 'Show typing',
      hint: '',
      fallback: 'false',
      value: 'false',
    },
  ],
  orgs: [{ orgId: NUMBER.orgId, orgName: 'Acme Logistics', enabled: true, overrides: [] }],
};

beforeEach(() => {
  adminFetch.mockReset();
});

describe('the linked phones page', () => {
  it('lists each phone with its state and pauses one with a reason', async () => {
    adminFetch.mockImplementation((path: string) =>
      Promise.resolve(path.includes('/numbers?') ? { items: [NUMBER], nextCursor: null } : { ok: true }),
    );
    render(<NumbersPage />);
    expect(await screen.findByText('Acme Logistics')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Manage' }));
    const pause = screen.getByRole('button', { name: 'Pause sending' });
    expect(pause).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Reason|Why are you/), 'Customer asked');
    await userEvent.click(pause);
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        `/admin/whatsapp-linked/numbers/${NUMBER.id}/pause`,
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: 'Customer asked' }) }),
      ),
    );
  });

  it('says what is missing when no phone is linked', async () => {
    adminFetch.mockResolvedValue({ items: [], nextCursor: null });
    render(<NumbersPage />);
    expect(await screen.findByText('No phone is linked yet')).toBeInTheDocument();
  });

  it('asks twice before unlinking', async () => {
    adminFetch.mockResolvedValue({ items: [NUMBER], nextCursor: null });
    render(<NumbersPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Manage' }));
    await userEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(screen.getByRole('button', { name: 'Yes, unlink this number' })).toBeDisabled();
    expect(adminFetch).not.toHaveBeenCalledWith(expect.stringContaining('/unlink'), expect.anything());
  });
});

describe('the limits page', () => {
  it('saves only the values that changed, with the reason', async () => {
    adminFetch.mockResolvedValue(SETTINGS);
    render(<SettingsPage />);
    const cap = await screen.findByDisplayValue('50');
    await userEvent.clear(cap);
    await userEvent.type(cap, '30');
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getAllByLabelText(/Reason|Why are you/)[1]!, 'Lower for the trial');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/whatsapp-linked/settings',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ values: { default_daily_cap: '30' }, reason: 'Lower for the trial' }),
        }),
      ),
    );
  });

  it('shows who has the method switched on', async () => {
    adminFetch.mockResolvedValue(SETTINGS);
    render(<SettingsPage />);
    expect(await screen.findByText(/Switched on/)).toBeInTheDocument();
    expect(screen.getByText(/Off for every organisation/)).toBeInTheDocument();
  });
});
