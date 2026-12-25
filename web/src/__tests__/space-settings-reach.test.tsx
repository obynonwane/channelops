import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';

const get = vi.fn();
const list = vi.fn();
const me = vi.fn();
const patchEmailSender = vi.fn();
const domains = vi.fn();
const setActiveSpaceId = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 's-1' }), useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, onClick }: { children: React.ReactNode; href: string; onClick?: () => void }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ setActiveSpaceId }) }));
vi.mock('../lib/api', () => ({
  spaces: {
    joinRequests: () => Promise.resolve({ requests: [] }),
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
    update: vi.fn(),
    members: () => Promise.resolve({ members: [] }),
    memberCandidates: () => Promise.resolve({ users: [] }),
    patchEmailSender: (...a: unknown[]) => patchEmailSender(...a),
  },
  emailDomains: { list: (...a: unknown[]) => domains(...a) },
  auth: { me: (...a: unknown[]) => me(...a) },
}));

import SpaceSettingsPage from '../app/(app)/spaces/[id]/settings/page';

const space = {
  id: 's-1',
  name: 'Partners EU',
  description: null,
  status: 'active',
  approvalMode: false,
  openToJoin: false,
  createdAt: '2026-11-01T00:00:00Z',
  emailDomainId: null,
  emailFromAddress: '',
  emailFromName: '',
};

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({ space });
  me.mockResolvedValue({ orgRole: null });
  list.mockResolvedValue({ spaces: [{ ...space, myRole: 'space_admin' }] });
  domains.mockResolvedValue({
    domains: [
      { id: 'd1', domain: 'mail.walk.test', status: 'verified', isPrimary: false, fromName: '', fromAddress: '' },
      { id: 'd2', domain: 'pending.walk.test', status: 'pending', isPrimary: false, fromName: '', fromAddress: '' },
    ],
  });
  patchEmailSender.mockResolvedValue({ space: { ...space, emailDomainId: 'd1' } });
});
afterEach(cleanup);

describe('Space settings: what a Space Admin runs from here', () => {
  it('links to the Space’s webhooks and endpoint monitors', async () => {
    render(<SpaceSettingsPage />);
    const hooks = await screen.findByRole('link', { name: /webhooks/i });
    const monitors = screen.getByRole('link', { name: /endpoint monitors/i });
    expect(hooks.getAttribute('href')).toBe('/settings/webhooks');
    expect(monitors.getAttribute('href')).toBe('/settings/endpoint-monitors');
  });

  it('makes the Space the active one before opening those pages', async () => {
    render(<SpaceSettingsPage />);
    fireEvent.click(await screen.findByRole('link', { name: /webhooks/i }));
    expect(setActiveSpaceId).toHaveBeenCalledWith('s-1');
  });

  it('lets a Space Admin choose a verified sending domain, and only verified ones', async () => {
    render(<SpaceSettingsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Configure' }));
    await waitFor(() => expect(screen.getByRole('option', { name: 'mail.walk.test' })).toBeTruthy());
    expect(screen.queryByRole('option', { name: 'pending.walk.test' })).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: '' }), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(patchEmailSender).toHaveBeenCalledWith('s-1', expect.objectContaining({ emailDomainId: 'd1' })),
    );
  });

  it('shows an Operator neither the links nor the sender', async () => {
    list.mockResolvedValue({ spaces: [{ ...space, myRole: 'space_operator' }] });
    render(<SpaceSettingsPage />);
    await screen.findByText('Members');
    expect(screen.queryByRole('link', { name: /webhooks/i })).toBeNull();
    expect(screen.queryByText('Email sender')).toBeNull();
  });
});
