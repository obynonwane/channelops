import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const setActiveSpaceId = vi.fn();
let ctx = {
  spacesLoaded: true,
  activeSpaceId: 'a' as string | null,
  activeSpace: { id: 'a', name: 'Default' } as { id: string; name: string } | null,
  joinedSpaces: [
    { id: 'a', name: 'Default', myRole: 'space_operator' },
    { id: 'b', name: 'Partners', myRole: 'space_operator' },
    { id: 'c', name: 'Read only', myRole: 'space_viewer' },
  ] as { id: string; name: string; myRole: string | null }[],
  setActiveSpaceId,
};
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ctx }));
vi.mock('../lib/api', () => ({ auth: { me: vi.fn(async () => ({ orgRole: null })) } }));

import AddingToSpace from '../components/AddingToSpace';

describe('AddingToSpace', () => {
  beforeEach(() => {
    setActiveSpaceId.mockClear();
    ctx = { ...ctx, activeSpaceId: 'a', activeSpace: { id: 'a', name: 'Default' } };
  });

  it('says which Space the channel goes to', async () => {
    render(<AddingToSpace />);
    const line = await screen.findByText(/Adding to the/);
    expect(line.textContent).toBe('Adding to the Default Space.');
  });

  it('offers only the Spaces the person can add channels to, and switches when another is chosen', async () => {
    render(<AddingToSpace />);
    const select = (await screen.findByLabelText('Space')) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['Default', 'Partners']);
    fireEvent.change(select, { target: { value: 'b' } });
    expect(setActiveSpaceId).toHaveBeenCalledWith('b');
  });

  it('asks to choose a Space when none is active', async () => {
    ctx = { ...ctx, activeSpaceId: null, activeSpace: null };
    render(<AddingToSpace />);
    expect(await screen.findByText(/Choose the Space/)).toBeTruthy();
  });

  it('shows nothing while the Spaces are loading', () => {
    ctx = { ...ctx, spacesLoaded: false };
    const { container } = render(<AddingToSpace />);
    expect(container.textContent).toBe('');
  });

  it('warns when the active Space is one the person cannot add channels to, and offers the ones they can', async () => {
    ctx = { ...ctx, activeSpaceId: 'c', activeSpace: { id: 'c', name: 'Read only' } };
    render(<AddingToSpace />);
    expect(await screen.findByText(/cannot add channels to the/)).toBeTruthy();
    const select = screen.getByLabelText('Space') as HTMLSelectElement;
    expect(select.value).toBe('');
    expect([...select.options].map((o) => o.text)).toEqual(['Choose a Space…', 'Default', 'Partners']);
  });

  it('offers the one Space they can use when it differs from the active one', async () => {
    ctx = {
      ...ctx,
      activeSpaceId: 'c',
      activeSpace: { id: 'c', name: 'Read only' },
      joinedSpaces: ctx.joinedSpaces.filter((s) => s.id !== 'b'),
    };
    render(<AddingToSpace />);
    const select = (await screen.findByLabelText('Space')) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['Choose a Space…', 'Default']);
  });

  it('tells a person with no Space to add to, that they cannot add channels', async () => {
    ctx = { ...ctx, joinedSpaces: ctx.joinedSpaces.filter((s) => s.id === 'c') };
    render(<AddingToSpace />);
    expect(await screen.findByText(/cannot add channels in any of your Spaces/)).toBeTruthy();
    expect(screen.queryByLabelText('Space')).toBeNull();
  });

  it('shows the Space line before the role has loaded', () => {
    render(<AddingToSpace />);
    expect(screen.getByText(/Adding to the/)).toBeTruthy();
  });
});
