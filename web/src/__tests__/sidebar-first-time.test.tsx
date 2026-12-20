import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const status = vi.fn();
const me = vi.fn();
let space = { activeSpace: null as unknown, joinedSpaces: [] as unknown[], showSpaces: false };

vi.mock('../lib/api', () => ({
  auth: {
    me: (...a: unknown[]) => me(...a),
    session: () => Promise.resolve({ user: null }),
    signOut: vi.fn(),
  },
  onboarding: { status: (...a: unknown[]) => status(...a) },
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ ...space, setActiveSpaceId: vi.fn() }),
}));

import { SidebarNav } from '../components/SidebarNav';

const onlySpace = { id: 's1', name: 'Default' };

beforeEach(() => {
  vi.resetAllMocks();
  me.mockResolvedValue({ orgRole: 'org_owner' });
  status.mockResolvedValue({
    channelConnected: false,
    hasChannels: false,
    testSent: false,
    teammateInvited: false,
    complete: true,
  });
  space = { activeSpace: onlySpace, joinedSpaces: [onlySpace], showSpaces: false };
});

describe('the sidebar of a new account', () => {
  it('shows no Spaces: no picker, no Spaces item, no browse link', async () => {
    render(<SidebarNav />);
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: 'Spaces' })).toBeNull();
    expect(screen.queryByText('Browse spaces →')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('shows Spaces once there are two or more', async () => {
    space = { activeSpace: onlySpace, joinedSpaces: [onlySpace], showSpaces: true };
    render(<SidebarNav />);
    expect(screen.getByRole('link', { name: 'Spaces' })).toBeTruthy();
    expect(screen.getByText('Browse spaces →')).toBeTruthy();
  });

  it('hides Partners and Segments until a channel exists', async () => {
    render(<SidebarNav />);
    await waitFor(() => expect(status).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: 'Partners' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Segments' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Channels' })).toBeTruthy();
  });

  it('shows Partners and Segments once a channel exists', async () => {
    status.mockResolvedValue({
      channelConnected: true,
      hasChannels: true,
      testSent: false,
      teammateInvited: false,
      complete: true,
    });
    render(<SidebarNav />);
    expect(await screen.findByRole('link', { name: 'Partners' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Segments' })).toBeTruthy();
  });

  it('keeps Partners and Segments when the status cannot be read', async () => {
    status.mockRejectedValue(new Error('down'));
    render(<SidebarNav />);
    expect(await screen.findByRole('link', { name: 'Partners' })).toBeTruthy();
  });
});

describe('the setup checklist', () => {
  it('asks for the channel in the space the person works in', async () => {
    status.mockResolvedValue({
      channelConnected: false,
      hasChannels: true,
      testSent: false,
      teammateInvited: false,
      complete: false,
    });
    space = {
      activeSpace: onlySpace,
      joinedSpaces: [onlySpace],
      showSpaces: false,
      activeSpaceId: 's1',
    } as typeof space;
    render(<SidebarNav />);
    await waitFor(() => expect(status).toHaveBeenCalledWith('s1'));
    expect(await screen.findByText('Connect a channel')).toBeTruthy();
  });
});
