import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const list = vi.fn();
const remove = vi.fn();
vi.mock('../lib/email-designs-api', async (original) => ({
  ...(await original<typeof import('../lib/email-designs-api')>()),
  emailImages: { list: (...a: unknown[]) => list(...a), remove: (...a: unknown[]) => remove(...a) },
}));

import PictureGrid, { LibrarySpace, PictureLibrarySection } from '../components/PictureLibrary';
import LookPictureField from '../components/LookPictureField';

const images = [
  {
    id: 'i1',
    name: 'logo.png',
    url: 'https://r2.test/a.png',
    sizeBytes: 10,
    createdAt: '2026-12-01T00:00:00Z',
    canRemove: true,
  },
  {
    id: 'i2',
    name: 'team.jpg',
    url: 'https://r2.test/b.jpg',
    sizeBytes: 20,
    createdAt: '2026-11-01T00:00:00Z',
    canRemove: false,
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  list.mockResolvedValue({ images });
});

describe('the picture library', () => {
  it('lists the Space’s pictures and picks one', async () => {
    const onPick = vi.fn();
    render(<PictureGrid spaceId="s1" onPick={onPick} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use team.jpg' }));
    expect(onPick).toHaveBeenCalledWith('https://r2.test/b.jpg');
    expect(list).toHaveBeenCalledWith('s1');
  });

  it('says so when there are no pictures', async () => {
    list.mockResolvedValue({ images: [] });
    render(<PictureGrid spaceId="s1" />);
    expect(await screen.findByText(/No pictures yet/)).toBeTruthy();
  });

  it('removes a picture and reloads the list', async () => {
    remove.mockResolvedValue({ ok: true });
    render(<PictureLibrarySection spaceId="s1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove logo.png' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('i1'));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it('shows why a picture cannot be removed', async () => {
    remove.mockRejectedValue(new Error('This picture is still used by a design.'));
    render(<PictureGrid spaceId="s1" manage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove logo.png' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This picture is still used by a design.');
  });

  it('offers the library in a picture field only inside a Space', async () => {
    const onChange = vi.fn();
    const field = <LookPictureField value="" onChange={onChange} upload={null} />;
    const { unmount } = render(field);
    expect(screen.queryByRole('button', { name: 'Choose from your pictures' })).toBeNull();
    unmount();
    render(<LibrarySpace.Provider value="s1">{field}</LibrarySpace.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Choose from your pictures' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use logo.png' }));
    expect(onChange).toHaveBeenCalledWith('https://r2.test/a.png');
    expect(screen.queryByRole('button', { name: 'Use logo.png' })).toBeNull();
  });

  it('loads more pictures when there are more than one page', async () => {
    list.mockResolvedValueOnce({ images: [images[0]], nextCursor: 'c1' });
    list.mockResolvedValueOnce({ images: [images[1]], nextCursor: null });
    render(<PictureGrid spaceId="s1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more pictures' }));
    expect(await screen.findByAltText('team.jpg')).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith('s1', 'c1');
    expect(screen.queryByRole('button', { name: 'Show more pictures' })).toBeNull();
  });

  it('clears the old Space’s pictures while another Space loads', async () => {
    const { rerender } = render(<PictureGrid spaceId="s1" />);
    await screen.findByAltText('logo.png');
    list.mockReturnValue(new Promise(() => {}));
    rerender(<PictureGrid spaceId="s2" />);
    expect(screen.queryByAltText('logo.png')).toBeNull();
  });

  it('shows Remove only on pictures the caller may remove', async () => {
    render(<PictureGrid spaceId="s1" manage />);
    await screen.findByAltText('logo.png');
    expect(screen.getByRole('button', { name: 'Remove logo.png' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove team.jpg' })).toBeNull();
  });
});
