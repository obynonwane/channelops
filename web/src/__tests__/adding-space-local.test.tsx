import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const setActiveSpaceId = vi.fn();
const ctx = {
  spacesLoaded: true,
  activeSpaceId: 'a' as string | null,
  activeSpace: { id: 'a', name: 'Default' } as { id: string; name: string } | null,
  joinedSpaces: [
    { id: 'a', name: 'Default', myRole: 'space_operator' },
    { id: 'b', name: 'Partners', myRole: 'space_operator' },
  ],
  setActiveSpaceId,
};
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ctx }));
vi.mock('../lib/api', () => ({ auth: { me: vi.fn(async () => ({ orgRole: null })) } }));

import AddingToSpace from '../components/AddingToSpace';
import { inActiveSpace, setActiveSpaceChecked } from '../lib/recent-spaces';

describe('choosing the Space a channel is added to', () => {
  beforeEach(() => {
    setActiveSpaceId.mockClear();
    setActiveSpaceChecked(true);
    localStorage.setItem('channelops_active_space', 'a');
  });

  it('does not change the active Space, and says which Space the channel goes to', async () => {
    render(<AddingToSpace />);
    fireEvent.change(await screen.findByLabelText('Space'), { target: { value: 'b' } });
    expect(setActiveSpaceId).not.toHaveBeenCalled();
    expect((await screen.findByText(/Adding to the/)).textContent).toBe('Adding to the Partners Space.');
  });

  it('sends the chosen Space with the add request while the form is open, and the active one after it closes', async () => {
    const { unmount } = render(<AddingToSpace />);
    fireEvent.change(await screen.findByLabelText('Space'), { target: { value: 'b' } });
    expect(inActiveSpace({ name: 'x' })).toEqual({ name: 'x', spaceId: 'b' });
    unmount();
    expect(inActiveSpace({ name: 'x' })).toEqual({ name: 'x', spaceId: 'a' });
  });

  it('keeps a Space the request already names', () => {
    expect(inActiveSpace({ spaceId: 'z' })).toEqual({ spaceId: 'z' });
  });
});
