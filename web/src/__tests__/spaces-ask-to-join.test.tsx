import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const directory = vi.fn();
const askToJoin = vi.fn();
const withdrawRequest = vi.fn();

vi.mock('../lib/api', () => ({
  spaces: {
    allJoinRequests: () => Promise.resolve({ requests: [], count: 0 }),
    directory: (...a: unknown[]) => directory(...a),
    askToJoin: (...a: unknown[]) => askToJoin(...a),
    withdrawRequest: (...a: unknown[]) => withdrawRequest(...a),
  },
  auth: { me: () => Promise.resolve({ orgRole: null }) },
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

const closed = (over: Record<string, unknown> = {}) => ({
  id: 's-closed',
  name: 'Closed space',
  description: null,
  status: 'active',
  approvalMode: false,
  createdAt: '2026-11-01T00:00:00Z',
  openToJoin: false,
  isMember: false,
  myRequest: null,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  directory.mockResolvedValue({ spaces: [closed()] });
});

describe('Asking to join a Space that is by invitation', () => {
  it('sends the request, then shows that it was sent with a Withdraw button', async () => {
    askToJoin.mockResolvedValue({ request: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } });
    render(<SpacesDirectoryPage />);
    const ask = await screen.findByRole('button', { name: 'Ask to join' });
    directory.mockResolvedValue({
      spaces: [closed({ myRequest: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } })],
    });
    fireEvent.click(ask);
    await waitFor(() => expect(askToJoin).toHaveBeenCalledWith('s-closed'));
    expect(await screen.findByText('Request sent')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull();
  });

  it('withdraws a request and offers Ask to join again', async () => {
    directory.mockResolvedValue({
      spaces: [closed({ myRequest: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } })],
    });
    withdrawRequest.mockResolvedValue({ ok: true });
    render(<SpacesDirectoryPage />);
    const withdraw = await screen.findByRole('button', { name: 'Withdraw' });
    directory.mockResolvedValue({ spaces: [closed()] });
    fireEvent.click(withdraw);
    await waitFor(() => expect(withdrawRequest).toHaveBeenCalledWith('s-closed'));
    expect(await screen.findByRole('button', { name: 'Ask to join' })).toBeTruthy();
  });

  it('offers Send again once a day has passed', async () => {
    const dayAgo = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    directory.mockResolvedValue({
      spaces: [closed({ myRequest: { id: 'r1', status: 'pending', lastNotifiedAt: dayAgo } })],
    });
    askToJoin.mockResolvedValue({ request: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } });
    render(<SpacesDirectoryPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send again' }));
    await waitFor(() => expect(askToJoin).toHaveBeenCalledWith('s-closed'));
  });

  it('shows a plain message when the request cannot be sent', async () => {
    askToJoin.mockRejectedValue(new Error('You can ask again tomorrow.'));
    render(<SpacesDirectoryPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByText('You can ask again tomorrow.')).toBeTruthy();
  });
});
