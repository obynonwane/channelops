import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const me = vi.fn();
const create = vi.fn();
let joined: unknown[] = [];
let query = '';

vi.mock('../lib/api', () => ({
  spaces: {
    directory: () => Promise.resolve({ spaces: [] }),
    allJoinRequests: () => Promise.resolve({ requests: [], count: 0 }),
    join: vi.fn(),
    leave: vi.fn(),
    create: (...a: unknown[]) => create(...a),
  },
  auth: { me: (...a: unknown[]) => me(...a) },
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
const replace = vi.fn();
const router = { replace, push: vi.fn() };
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(query),
  useRouter: () => router,
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({
    refresh: vi.fn(),
    setActiveSpaceId: vi.fn(),
    joinedSpaces: joined,
    activeSpaceId: 's1',
  }),
}));

import SpacesDirectoryPage from '../app/(app)/spaces/page';

beforeEach(() => {
  vi.resetAllMocks();
  me.mockResolvedValue({ orgRole: null });
  joined = [{ id: 's1', name: 'Ops', myRole: 'space_operator' }];
  query = '';
});

describe('creating a Space from the Spaces page', () => {
  it('shows "+ New Space" to an operator, not only to owners and admins', async () => {
    render(<SpacesDirectoryPage />);
    expect(await screen.findByRole('button', { name: '+ New Space' })).toBeTruthy();
  });

  it('does not show it to a viewer', async () => {
    joined = [{ id: 's1', name: 'Ops', myRole: 'space_viewer' }];
    render(<SpacesDirectoryPage />);
    await screen.findByText('Spaces');
    expect(screen.queryByRole('button', { name: '+ New Space' })).toBeNull();
  });

  it('opens the form when the link says ?new=1', async () => {
    query = 'new=1';
    render(<SpacesDirectoryPage />);
    expect(await screen.findByPlaceholderText('Space name')).toBeTruthy();
  });

  it('explains what a Space is, in plain words', async () => {
    render(<SpacesDirectoryPage />);
    expect(await screen.findByText(/A Space keeps one team's channels, messages and members apart/)).toBeTruthy();
  });

  it('closes the form once the Space is created, even when the link said ?new=1', async () => {
    query = 'new=1';
    create.mockResolvedValue({ space: { id: 's2', name: 'Marketing' } });
    render(<SpacesDirectoryPage />);
    fireEvent.change(await screen.findByPlaceholderText('Space name'), { target: { value: 'Marketing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create space' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByPlaceholderText('Space name')).toBeNull());
  });

  it('clears ?new=1 once the form is open, so the Create a Space link works again after Cancel', async () => {
    query = 'new=1';
    render(<SpacesDirectoryPage />);
    await screen.findByPlaceholderText('Space name');
    expect(replace).toHaveBeenCalledWith('/spaces');
  });
});
