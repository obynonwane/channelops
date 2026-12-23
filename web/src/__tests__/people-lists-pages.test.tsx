import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const membersPage = vi.fn();
const invitesPage = vi.fn();
const spacesList = vi.fn();

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('../lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../lib/api')>();
  return {
    ...original,
    team: {
      ...original.team,
      membersPage: (...a: unknown[]) => membersPage(...a),
      invitesPage: (...a: unknown[]) => invitesPage(...a),
    },
    spaces: { ...original.spaces, list: (...a: unknown[]) => spacesList(...a) },
    auth: {
      ...original.auth,
      session: () => Promise.resolve({ user: { id: 'm1' } }),
      me: () => Promise.resolve({ orgRole: 'org_owner' }),
    },
  };
});

import TeamPage from '../app/(app)/settings/team/page';

const person = (n: number) => ({
  id: `m${n}`,
  name: `Person ${n}`,
  email: `p${n}@example.com`,
  orgRole: n === 1 ? 'org_owner' : null,
  createdAt: '2026-12-01T10:00:00Z',
});

const invite = (n: number) => ({
  id: `i${n}`,
  email: `invitee${n}@example.com`,
  orgRole: null,
  invitedBy: 'm1',
  expiresAt: '2027-01-01T10:00:00Z',
  createdAt: '2026-12-01T10:00:00Z',
});

beforeEach(() => {
  membersPage.mockReset();
  invitesPage.mockReset();
  spacesList.mockReset().mockResolvedValue({ spaces: [] });
});
afterEach(() => {
  cleanup();
});

describe('Team page', () => {
  it('pages the members and the pending invites on their own', async () => {
    membersPage
      .mockResolvedValueOnce({ members: [person(1), person(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ members: [person(3)], nextCursor: null });
    invitesPage
      .mockResolvedValueOnce({ invites: [invite(1)], nextCursor: 'd', total: 2 })
      .mockResolvedValueOnce({ invites: [invite(2)], nextCursor: null });
    render(<TeamPage />);
    expect(await screen.findByText('Showing 2 of 3')).toBeTruthy();
    expect(await screen.findByText('Showing 1 of 2')).toBeTruthy();
    const [moreMembers, moreInvites] = screen.getAllByRole('button', { name: 'Show more' });
    fireEvent.click(moreMembers!);
    expect(await screen.findByText('Person 3')).toBeTruthy();
    fireEvent.click(moreInvites!);
    expect(await screen.findByText('invitee2@example.com')).toBeTruthy();
    expect(membersPage).toHaveBeenLastCalledWith({ cursor: 'c' });
    expect(invitesPage).toHaveBeenLastCalledWith({ cursor: 'd' });
  });
});
