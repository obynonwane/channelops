import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const directory = vi.fn();
const setActiveSpaceId = vi.fn();
const push = vi.fn();
const toastSuccess = vi.fn();

vi.mock('../lib/api', () => ({
  spaces: {
    allJoinRequests: () => Promise.resolve({ requests: [], count: 0 }),
    directory: (...a: unknown[]) => directory(...a),
    join: vi.fn(),
    leave: vi.fn(),
    create: vi.fn(),
  },
  auth: { me: () => Promise.resolve({ orgRole: null }) },
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ refresh: vi.fn(), setActiveSpaceId, joinedSpaces: [], activeSpaceId: 's2' }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push }),
}));
vi.mock('../components/Toaster', () => ({ toast: { success: (m: string) => toastSuccess(m) } }));

import SpacesDirectoryPage from '../app/(app)/spaces/page';

const space = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  description: null,
  status: 'active',
  openToJoin: false,
  isMember: true,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  directory.mockResolvedValue({
    spaces: [space('s1', 'Support'), space('s2', 'Marketing'), space('s3', 'Trails', { description: 'trails team' })],
  });
});

describe('Spaces page: knowing which Space you are in', () => {
  it('marks the current Space and offers Switch only on the others', async () => {
    render(<SpacesDirectoryPage />);
    await screen.findByText('Marketing');
    expect(screen.getByText('CURRENT')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Switch to this Space' })).toHaveLength(2);
  });

  it('switching says which Space you are now in and opens its dashboard', async () => {
    render(<SpacesDirectoryPage />);
    await screen.findByText('Support');
    fireEvent.click(screen.getAllByRole('button', { name: 'Switch to this Space' })[0]!);
    expect(setActiveSpaceId).toHaveBeenCalledWith('s1');
    expect(toastSuccess).toHaveBeenCalledWith('Now in Support');
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('searches by name or description', async () => {
    render(<SpacesDirectoryPage />);
    await screen.findByText('Support');
    fireEvent.change(screen.getByLabelText('Search Spaces'), { target: { value: 'trails' } });
    expect(screen.queryByText('Support')).toBeNull();
    expect(screen.getByText('Trails')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search Spaces'), { target: { value: 'zzz' } });
    expect(screen.getByText(/No Space matches/)).toBeTruthy();
  });

  it('shows 10 at a time and loads more on request', async () => {
    directory.mockResolvedValue({ spaces: Array.from({ length: 13 }, (_, i) => space(`x${i}`, `Space ${i}`)) });
    render(<SpacesDirectoryPage />);
    await screen.findByText('Space 0');
    expect(screen.queryByText('Space 12')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Show more \(3 left\)/ }));
    expect(screen.getByText('Space 12')).toBeTruthy();
  });

  it('lists the current Space first even when it would fall past the first 10', async () => {
    directory.mockResolvedValue({
      spaces: [...Array.from({ length: 12 }, (_, i) => space(`x${i}`, `Space ${i}`)), space('s2', 'Marketing')],
    });
    render(<SpacesDirectoryPage />);
    await screen.findByText('Space 0');
    expect(screen.getByText('CURRENT')).toBeTruthy();
    expect(screen.getByText('Marketing')).toBeTruthy();
  });
});
