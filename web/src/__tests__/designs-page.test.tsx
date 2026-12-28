import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  copy: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
  preview: vi.fn(),
  uploadImage: vi.fn(),
}));
vi.mock('../lib/email-designs-api', async (original) => ({
  ...(await original<typeof import('../lib/email-designs-api')>()),
  emailDesigns: api,
}));
let ctx = { activeSpaceId: 's1' as string | null, spacesLoaded: true };
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ctx }));

import DesignsPage from '../app/(app)/designs/page';
import { newDesign } from '../lib/email-designs-api';

const make = (id: string, name: string) => ({
  id,
  spaceId: 's1',
  name,
  content: newDesign(),
  createdBy: 'u',
  createdAt: '',
  updatedAt: '',
});

beforeEach(() => {
  vi.resetAllMocks();
  ctx = { activeSpaceId: 's1', spacesLoaded: true };
  api.list.mockResolvedValue({ designs: [make('a', 'Plain')] });
  api.preview.mockResolvedValue({ html: '<p>x</p>', text: 'x', bytes: 1, warnings: [], tooLarge: false });
});

describe('the Designs page', () => {
  it('lists the Space’s designs and opens the first one', async () => {
    render(<DesignsPage />);
    expect(await screen.findByDisplayValue('Plain')).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith('s1');
  });

  it('says so when the Space has no design yet', async () => {
    api.list.mockResolvedValue({ designs: [] });
    render(<DesignsPage />);
    expect(await screen.findByText(/No designs yet/)).toBeTruthy();
  });

  it('makes a new design and opens it', async () => {
    api.create.mockResolvedValue({ design: make('b', 'New design 1') });
    render(<DesignsPage />);
    await screen.findByDisplayValue('Plain');
    fireEvent.click(screen.getByText('New design'));
    fireEvent.click(screen.getByText('Start blank'));
    expect(await screen.findByDisplayValue('New design 1')).toBeTruthy();
    expect(api.create.mock.calls[0]![0]).toMatchObject({ spaceId: 's1', name: 'New design 1' });
  });

  it('asks twice before deleting, then removes the design', async () => {
    api.remove.mockResolvedValue({ ok: true });
    render(<DesignsPage />);
    await screen.findByDisplayValue('Plain');
    fireEvent.click(screen.getByText('Delete'));
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Delete for good?'));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('a'));
    expect(await screen.findByText(/No designs yet/)).toBeTruthy();
  });

  it('shows the api’s plain message when a copy fails', async () => {
    api.copy.mockRejectedValue(new Error('You do not have access to save designs in that Space.'));
    render(<DesignsPage />);
    await screen.findByDisplayValue('Plain');
    fireEvent.click(screen.getByText('Copy'));
    expect(await screen.findByText(/do not have access/)).toBeTruthy();
  });

  it('asks to choose a Space when there is none', async () => {
    ctx = { activeSpaceId: null, spacesLoaded: true };
    render(<DesignsPage />);
    expect(await screen.findByText(/Choose a Space/)).toBeTruthy();
  });

  it('names a new design with the lowest number not in use', async () => {
    api.list.mockResolvedValue({ designs: [make('a', 'New design 1'), make('c', 'New design 3')] });
    api.create.mockResolvedValue({ design: make('b', 'New design 2') });
    render(<DesignsPage />);
    await screen.findByDisplayValue('New design 1');
    fireEvent.click(screen.getByText('New design'));
    fireEvent.click(screen.getByText('Start blank'));
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0]![0]).toMatchObject({ name: 'New design 2' });
  });

  it('offers a gallery of looks, and makes a design named for the look chosen', async () => {
    api.create.mockResolvedValue({ design: make('b', 'Editorial') });
    render(<DesignsPage />);
    await screen.findByDisplayValue('Plain');
    fireEvent.click(screen.getByText('New design'));
    expect(screen.getByText('Start from a look')).toBeTruthy();
    fireEvent.click(screen.getByText('Editorial'));
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0]![0]).toMatchObject({ spaceId: 's1', name: 'Editorial' });
    expect(api.create.mock.calls[0]![0].content.font).toBe('serif');
    expect(await screen.findByDisplayValue('Editorial')).toBeTruthy();
  });

  it('numbers a look that is already in the Space, and can be cancelled', async () => {
    api.list.mockResolvedValue({ designs: [make('a', 'Midnight')] });
    api.create.mockResolvedValue({ design: make('b', 'Midnight 2') });
    render(<DesignsPage />);
    await screen.findByDisplayValue('Midnight');
    fireEvent.click(screen.getByText('New design'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Start from a look')).toBeNull();
    fireEvent.click(screen.getByText('New design'));
    fireEvent.click(within(screen.getByLabelText('Start from a look')).getByText('Midnight'));
    await waitFor(() => expect(api.create.mock.calls[0]![0].name).toBe('Midnight 2'));
  });
});
