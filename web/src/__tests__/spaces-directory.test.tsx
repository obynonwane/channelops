import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const directory = vi.fn();
const join = vi.fn();
const leave = vi.fn();
const create = vi.fn();
const me = vi.fn();

vi.mock('../lib/api', () => ({
  spaces: {
    allJoinRequests: () => Promise.resolve({ requests: [], count: 0 }),
    directory: (...a: unknown[]) => directory(...a),
    join: (...a: unknown[]) => join(...a),
    leave: (...a: unknown[]) => leave(...a),
    create: (...a: unknown[]) => create(...a),
  },
  auth: { me: (...a: unknown[]) => me(...a) },
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ refresh: vi.fn(), setActiveSpaceId: vi.fn(), joinedSpaces: [], activeSpaceId: null }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() }),
}));

import SpacesDirectoryPage from '../app/(app)/spaces/page';

const space = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  description: null,
  status: 'active',
  approvalMode: false,
  createdAt: '2026-11-01T00:00:00Z',
  emailDomainId: null,
  emailFromAddress: '',
  emailFromName: '',
  openToJoin: false,
  isMember: false,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  directory.mockResolvedValue({
    spaces: [space('s-open', 'Open space', { openToJoin: true }), space('s-closed', 'Closed space')],
  });
});

describe('Spaces directory', () => {
  it('offers Join only on a Space that is open to join, and Ask to join on the others', async () => {
    me.mockResolvedValue({ orgRole: null });
    render(<SpacesDirectoryPage />);
    await screen.findByText('Open space');
    expect(screen.getAllByRole('button', { name: 'Join' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Ask to join' })).toHaveLength(1);
    expect(screen.queryByText(/By invitation/i)).toBeNull();
  });

  it('lets the Org Owner join any Space', async () => {
    me.mockResolvedValue({ orgRole: 'org_owner' });
    render(<SpacesDirectoryPage />);
    await screen.findByText('Closed space');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Join' })).toHaveLength(2));
  });

  it('shows the new-Space button only to an Org Owner or Admin', async () => {
    me.mockResolvedValue({ orgRole: null });
    const { unmount } = render(<SpacesDirectoryPage />);
    await screen.findByText('Open space');
    expect(screen.queryByRole('button', { name: /New Space/ })).toBeNull();
    unmount();
    me.mockResolvedValue({ orgRole: 'org_admin' });
    render(<SpacesDirectoryPage />);
    expect(await screen.findByRole('button', { name: /New Space/ })).toBeTruthy();
  });

  it('shows the message the API gives when joining is refused', async () => {
    me.mockResolvedValue({ orgRole: null });
    join.mockRejectedValue(new Error('This Space is not open to join. Ask a Space Admin to add you.'));
    render(<SpacesDirectoryPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }));
    expect(await screen.findByText(/not open to join/)).toBeTruthy();
  });

  it('links to a Space’s settings for its Space Admin and for an Org Admin, and for nobody else', async () => {
    directory.mockResolvedValue({
      spaces: [
        space('s-mine', 'Mine', { isMember: true, myRole: 'space_admin' }),
        space('s-viewer', 'Viewer here', { isMember: true, myRole: 'space_viewer' }),
      ],
    });
    me.mockResolvedValue({ orgRole: null });
    const { unmount } = render(<SpacesDirectoryPage />);
    await screen.findByText('Mine');
    expect(screen.getAllByRole('link', { name: 'Settings' }).map((a) => a.getAttribute('href'))).toEqual([
      '/spaces/s-mine/settings',
    ]);
    unmount();
    me.mockResolvedValue({ orgRole: 'org_admin' });
    render(<SpacesDirectoryPage />);
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Settings' })).toHaveLength(2));
  });
});
