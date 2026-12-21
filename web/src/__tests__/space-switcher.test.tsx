import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const leave = vi.fn();
const refresh = vi.fn();
const setActiveSpaceId = vi.fn();
let ctx: { activeSpace: unknown; joinedSpaces: unknown[] };

vi.mock('../lib/api', () => ({ spaces: { leave: (...a: unknown[]) => leave(...a) } }));
vi.mock('next/link', () => ({
  default: ({ children, href, onClick }: { children: React.ReactNode; href: string; onClick?: () => void }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ ...ctx, setActiveSpaceId, refresh }),
}));

import { SpaceSwitcher } from '../components/SpaceSwitcher';

const space = (id: string, name: string, myRole = 'space_operator') => ({ id, name, myRole });
const ops = space('s1', 'Tech Operations');
const mkt = space('s2', 'Marketing');

beforeEach(() => {
  vi.resetAllMocks();
  ctx = { activeSpace: ops, joinedSpaces: [ops] };
});

describe('SpaceSwitcher', () => {
  it('always shows the name of the Space you are in, even with only one', () => {
    render(<SpaceSwitcher orgRole={null} />);
    expect(screen.getByRole('button', { name: /Tech Operations/ })).toBeTruthy();
  });

  it('lists your Spaces when opened, marks the active one, and switches', () => {
    ctx = { activeSpace: ops, joinedSpaces: [ops, mkt] };
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    expect(screen.getByRole('menuitem', { name: /Tech Operations/ }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('menuitem', { name: /Marketing/ }));
    expect(setActiveSpaceId).toHaveBeenCalledWith('s2');
  });

  it('links to all Spaces', () => {
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    expect(screen.getByRole('link', { name: 'All Spaces' }).getAttribute('href')).toBe('/spaces');
  });

  it('offers "Create a Space" to someone who can send, and not to a viewer', () => {
    const { unmount } = render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    expect(screen.getByRole('link', { name: 'Create a Space' }).getAttribute('href')).toBe('/spaces?new=1');
    unmount();
    const viewer = space('s1', 'Tech Operations', 'space_viewer');
    ctx = { activeSpace: viewer, joinedSpaces: [viewer] };
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    expect(screen.queryByRole('link', { name: 'Create a Space' })).toBeNull();
  });

  it('asks before leaving, then leaves and refreshes', async () => {
    ctx = { activeSpace: ops, joinedSpaces: [ops, mkt] };
    leave.mockResolvedValue({ ok: true });
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave this Space' }));
    expect(screen.getByText('Leave Tech Operations?')).toBeTruthy();
    expect(leave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(leave).toHaveBeenCalledWith('s1');
  });

  it('shows the reason when leaving is refused', async () => {
    ctx = { activeSpace: ops, joinedSpaces: [ops, mkt] };
    leave.mockRejectedValue(new Error('You need to be in at least one Space. Join another first.'));
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave this Space' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave' }));
    expect(await screen.findByText('You need to be in at least one Space. Join another first.')).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not offer to leave the only Space', () => {
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    expect(screen.queryByRole('button', { name: 'Leave this Space' })).toBeNull();
  });

  it('is still there, with Create a Space, for an admin who is in no Space yet', () => {
    ctx = { activeSpace: null, joinedSpaces: [] };
    render(<SpaceSwitcher orgRole="org_admin" />);
    fireEvent.click(screen.getByRole('button', { name: /Choose a Space/ }));
    expect(screen.getByRole('link', { name: 'All Spaces' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Create a Space' })).toBeTruthy();
  });

  it('tells the drawer to close when a link or a Space is chosen', () => {
    ctx = { activeSpace: ops, joinedSpaces: [ops, mkt] };
    const onNavigate = vi.fn();
    render(<SpaceSwitcher orgRole={null} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    fireEvent.click(screen.getByRole('link', { name: 'All Spaces' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Marketing/ }));
    expect(onNavigate).toHaveBeenCalledTimes(2);
  });
});

describe('SpaceSwitcher with many Spaces', () => {
  const many = Array.from({ length: 8 }, (_, i) => space(`m${i}`, `Team ${i}`));

  beforeEach(() => localStorage.clear());

  it('has no search box for a few Spaces and has one for many', () => {
    ctx = { activeSpace: ops, joinedSpaces: [ops, mkt] };
    const { unmount } = render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Tech Operations/ }));
    expect(screen.queryByLabelText('Search Spaces')).toBeNull();
    unmount();
    ctx = { activeSpace: many[0], joinedSpaces: many };
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Team 0/ }));
    fireEvent.change(screen.getByLabelText('Search Spaces'), { target: { value: 'team 5' } });
    expect(screen.getAllByRole('menuitem').filter((el) => /Team/.test(el.textContent ?? ''))).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Search Spaces'), { target: { value: 'zzz' } });
    expect(screen.getByText('No Space matches.')).toBeTruthy();
  });

  it('lists the most recently used Spaces first', () => {
    localStorage.setItem('channelops_recent_spaces', JSON.stringify(['m6', 'm3']));
    ctx = { activeSpace: many[0], joinedSpaces: many };
    render(<SpaceSwitcher orgRole={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Team 0/ }));
    const names = screen.getAllByRole('menuitem').map((el) => el.textContent);
    expect(names.slice(0, 2)).toEqual(['TTeam 6', 'TTeam 3']);
  });
});
