import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { adminFetch } = vi.hoisted(() => ({ adminFetch: vi.fn() }));
vi.mock('@/lib/admin-fetch', () => ({ adminFetch, isSuperAdmin: () => true }));

import ApprovalQueuePage from '../app/approval-queue/page';
import BotRequestsPage from '../app/bot-requests/page';
import FeatureFlagsPage from '../app/feature-flags/page';
import AdminUsersPage from '../app/admin-users/page';
import SessionsPage from '../app/sessions/page';

const APPROVAL = {
  id: 'ap-1',
  requestedBy: 'sam@example.com',
  actionType: 'large_credit',
  orgName: 'Acme Logistics',
  orgId: 'o-1',
  reason: 'Goodwill credit',
  status: 'pending',
  reviewedBy: null,
  reviewReason: null,
  expiresAt: null,
  createdAt: '2027-01-01T00:00:00Z',
};

const REQUEST = {
  id: 'br-1',
  orgId: 'o-1',
  orgName: 'Acme Logistics',
  platform: 'telegram',
  status: 'pending',
  botDisplayName: 'Acme Alerts',
  botUsername: 'acme_alerts_bot',
  notes: '',
  adminNotes: '',
  requestedAt: '2027-01-01T00:00:00Z',
};

const SESSION = {
  id: 's-1',
  email: 'sam@example.com',
  role: 'super_admin',
  issuedAt: '2027-01-01T00:00:00Z',
  expiresAt: '2027-01-02T00:00:00Z',
  lastSeenAt: null,
  userAgent: null,
  revokedAt: null,
};

let data: Record<string, unknown> = {};

beforeEach(() => {
  data = {};
  adminFetch.mockReset();
  adminFetch.mockImplementation((path: string) => {
    const key = Object.keys(data).find((k) => path.startsWith(k));
    return Promise.resolve(key ? data[key] : {});
  });
});

describe('approval queue', () => {
  it('explains an empty queue', async () => {
    data = { '/admin/approval-queue': { entries: [], total: 0, nextCursor: null } };
    render(<ApprovalQueuePage />);
    expect(await screen.findByText('No pending approvals')).toBeInTheDocument();
  });

  it('needs a note before approving, then posts it', async () => {
    data = { '/admin/approval-queue': { entries: [APPROVAL], total: 1, nextCursor: null } };
    render(<ApprovalQueuePage />);
    await userEvent.click(await screen.findByRole('button', { name: /Approve/ }));
    const note = screen.getByLabelText(/Approval note/);
    expect(note.tagName).toBe('TEXTAREA');
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /Approve/ }));
    expect(await screen.findByText('A note is required to approve.')).toBeInTheDocument();
    await userEvent.type(note, 'Checked with finance');
    await userEvent.click(within(dialog).getByRole('button', { name: /Approve/ }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/approval-queue/ap-1/approve',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });
});

describe('bot and app requests', () => {
  it('explains when nothing is waiting', async () => {
    data = { '/admin/managed-requests': { requests: [], total: 0, nextCursor: null } };
    render(<BotRequestsPage />);
    expect(await screen.findByText('Nothing is waiting')).toBeInTheDocument();
  });

  it('needs a reason to reject, typed in a text area', async () => {
    data = { '/admin/managed-requests': { requests: [REQUEST], total: 1, nextCursor: null } };
    render(<BotRequestsPage />);
    expect(await screen.findByText('Acme Alerts')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const reject = screen.getAllByRole('button', { name: /Reject/ }).at(-1)!;
    expect(reject).toBeDisabled();
    const box = document.querySelector('textarea')!;
    await userEvent.type(box, 'Name is taken');
    expect(reject).toBeEnabled();
  });
});

describe('feature flags', () => {
  it('saves a flag when its switch is flipped', async () => {
    data = {
      '/admin/feature-flags': {
        flags: { saml_sso: { trial: false } },
        tiers: ['trial'],
        flagNames: ['saml_sso'],
      },
    };
    render(<FeatureFlagsPage />);
    const toggle = await screen.findByRole('switch');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/feature-flags',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ flag: 'saml_sso', tier: 'trial', enabled: true }),
        }),
      ),
    );
  });
});

describe('admin team', () => {
  it('invites a person and reads the list again', async () => {
    data = { '/admin/admin-users': { users: [] } };
    render(<AdminUsersPage />);
    expect(await screen.findByText('No admin users yet')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Full name'), 'Jane Smith');
    await userEvent.type(screen.getByLabelText('Email'), 'jane@example.com');
    await userEvent.click(screen.getByRole('button', { name: /Send invite/ }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith('/admin/admin-users', expect.objectContaining({ method: 'POST' })),
    );
    expect(await screen.findByText(/Invite sent to jane@example.com/)).toBeInTheDocument();
  });
});

describe('sessions', () => {
  it('does not revoke when the confirmation is declined', async () => {
    data = { '/admin/sessions': { sessions: [SESSION] } };
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<SessionsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Revoke' }));
    expect(ask).toHaveBeenCalled();
    expect(adminFetch).not.toHaveBeenCalledWith('/admin/sessions/s-1/revoke', expect.anything());
    ask.mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/sessions/s-1/revoke',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });
});

describe('review dialog', () => {
  it('closes on Escape', async () => {
    data = { '/admin/approval-queue': { entries: [APPROVAL], total: 1, nextCursor: null } };
    render(<ApprovalQueuePage />);
    await userEvent.click(await screen.findByRole('button', { name: /Approve/ }));
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
