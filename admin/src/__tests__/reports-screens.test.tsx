import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { adminFetch } = vi.hoisted(() => ({ adminFetch: vi.fn() }));
vi.mock('@/lib/admin-fetch', () => ({ adminFetch, isSuperAdmin: () => true, getAdminRole: () => 'superadmin' }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));

import HomePage from '../app/page';
import AnalyticsPage from '../app/analytics/page';
import AuditLogPage from '../app/audit-log/page';
import DeliverabilityPage from '../app/deliverability/page';
import RejectionsPage from '../app/inbound-rejections/page';
import LoginPage from '../app/login/page';
import SetupPage from '../app/setup/page';

const ANALYTICS = {
  orgs: { total: 4, paid: 1, trial: 3, suspended: 0, emergencyStop: 0, byPlan: [{ plan: 'trial', count: 3 }] },
  users: { total: 9 },
  recentOrgs: [{ id: 'o1', name: 'Acme Logistics', plan: 'trial', createdAt: '2027-01-01T00:00:00Z' }],
  recentTrialActivity: [],
};

const ENTRY = {
  id: 'a1',
  actorRole: 'superadmin',
  actorEmail: 'sam@example.com',
  action: 'org.suspend',
  targetType: 'org',
  targetId: 'o1',
  targetName: 'Acme Logistics',
  beforeState: { suspended: false },
  afterState: { suspended: true },
  reason: 'Spam complaints',
  createdAt: '2027-01-01T00:00:00Z',
};

let data: Record<string, unknown> = {};

beforeEach(() => {
  data = {};
  adminFetch.mockReset();
  adminFetch.mockImplementation((path: string) => {
    const key = Object.keys(data).find((k) => path.startsWith(k));
    return Promise.resolve(key ? data[key] : {});
  });
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

describe('home and analytics', () => {
  it('shows the platform numbers and links', async () => {
    data = { '/admin/analytics': ANALYTICS };
    render(<HomePage />);
    expect(await screen.findByText('Total orgs')).toBeInTheDocument();
    expect(screen.getByText('25% conversion')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Audit log/ })).toHaveAttribute('href', '/audit-log');
  });

  it('shows recent organisations and explains an empty week of suppressions', async () => {
    data = {
      '/admin/analytics': ANALYTICS,
      '/admin/moderation/signals': { suppressionEvents: [], volumeFlags: [] },
    };
    render(<AnalyticsPage />);
    expect(await screen.findByText('Recently created organisations')).toBeInTheDocument();
    expect(screen.getByText('No suppression events this week')).toBeInTheDocument();
  });
});

describe('audit log', () => {
  it('opens the before and after of an entry', async () => {
    data = {
      '/admin/audit-log/options': { actions: ['org.suspend'], actors: [] },
      '/admin/audit-log': { entries: [ENTRY], total: 1, nextCursor: null },
    };
    render(<AuditLogPage />);
    const details = await screen.findByRole('button', { name: 'Details' });
    expect(screen.getByText('Acme Logistics')).toBeInTheDocument();
    expect(screen.queryByText('Before')).not.toBeInTheDocument();
    await userEvent.click(details);
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After')).toBeInTheDocument();
  });
});

describe('email deliverability', () => {
  const ROW = {
    orgId: 'o1',
    name: 'Acme Logistics',
    sends: 100,
    bounceRate: 1,
    complaintRate: 0,
    pausedAt: null,
    pausedReason: null,
    openAlerts: [],
  };

  it('needs a reason before pausing email', async () => {
    data = { '/admin/deliverability': { windowDays: 7, openAlertCount: 0, organisations: [ROW] } };
    render(<DeliverabilityPage />);
    const pause = await screen.findByRole('button', { name: 'Pause email' });
    expect(pause).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Reason for Acme Logistics'), 'Too many bounces');
    await userEvent.click(pause);
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/orgs/o1/email-pause',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });

  it('explains when nobody sent email', async () => {
    data = { '/admin/deliverability': { windowDays: 7, openAlertCount: 0, organisations: [] } };
    render(<DeliverabilityPage />);
    expect(await screen.findByText('No email sent')).toBeInTheDocument();
  });
});

describe('rejected replies', () => {
  it('explains an empty list, and names a reason in plain words', async () => {
    data = { '/admin/inbound-rejections': { items: [], nextCursor: null } };
    const first = render(<RejectionsPage />);
    expect(await screen.findByText('Nothing has been rejected')).toBeInTheDocument();
    first.unmount();
    data = {
      '/admin/inbound-rejections': {
        items: [
          { id: 'r1', provider: 'ses', providerMessageId: 'm-1', reason: 'spam', receivedAt: '2027-01-01T00:00:00Z' },
        ],
        nextCursor: null,
      },
    };
    render(<RejectionsPage />);
    expect(await screen.findByText('Marked as spam by the sender check')).toBeInTheDocument();
  });
});

describe('sign in and setup', () => {
  it('asks for the emailed code after the password', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ step: 'verify', pendingToken: 't' }) }),
    );
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText(/^Email/), 'sam@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByLabelText('Verification code')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled();
  });

  it('shows why an invite link does not work', async () => {
    window.history.pushState({}, '', '/setup?token=bad');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({ error: 'Invite expired.' }) }),
    );
    render(<SetupPage />);
    expect(await screen.findByText('Invite expired.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toBeInTheDocument();
  });
});

describe('analytics when the moderation read fails', () => {
  it('still shows the platform numbers', async () => {
    adminFetch.mockImplementation((path: string) =>
      path.startsWith('/admin/moderation') ? Promise.reject(new Error('down')) : Promise.resolve(ANALYTICS),
    );
    render(<AnalyticsPage />);
    expect(await screen.findByText('Recently created organisations')).toBeInTheDocument();
  });
});
