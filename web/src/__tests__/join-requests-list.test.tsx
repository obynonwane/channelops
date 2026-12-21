import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const joinRequests = vi.fn();
const decideRequest = vi.fn();

vi.mock('../lib/api', () => ({
  spaces: {
    joinRequests: (...a: unknown[]) => joinRequests(...a),
    decideRequest: (...a: unknown[]) => decideRequest(...a),
  },
}));

import { JoinRequestsList } from '../components/JoinRequestsList';

const request = { id: 'r1', spaceId: 's1', userId: 'u1', name: 'Sam Okafor', createdAt: '2026-12-20T10:00:00Z' };

beforeEach(() => {
  vi.resetAllMocks();
  joinRequests.mockResolvedValue({ requests: [request] });
  decideRequest.mockResolvedValue({ ok: true });
});

describe('requests to join a Space', () => {
  it('shows nothing when nobody is asking', async () => {
    joinRequests.mockResolvedValue({ requests: [] });
    const { container } = render(<JoinRequestsList spaceId="s1" />);
    await waitFor(() => expect(joinRequests).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('approves as a viewer by default', async () => {
    const onDecided = vi.fn();
    render(<JoinRequestsList spaceId="s1" onDecided={onDecided} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decideRequest).toHaveBeenCalledWith('s1', 'r1', true, 'space_viewer'));
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    expect(screen.queryByText('Sam Okafor')).toBeNull();
  });

  it('approves with the role the admin picked', async () => {
    render(<JoinRequestsList spaceId="s1" />);
    fireEvent.change(await screen.findByLabelText('Role for Sam Okafor'), { target: { value: 'space_operator' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decideRequest).toHaveBeenCalledWith('s1', 'r1', true, 'space_operator'));
  });

  it('declines without giving a role', async () => {
    render(<JoinRequestsList spaceId="s1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(decideRequest).toHaveBeenCalledWith('s1', 'r1', false, 'space_viewer'));
  });
});
