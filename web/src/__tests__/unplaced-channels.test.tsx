import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const unplaced = vi.fn();
const assign = vi.fn();

vi.mock('../lib/api', () => ({
  channels: { unplaced: (...a: unknown[]) => unplaced(...a), assign: (...a: unknown[]) => assign(...a) },
}));

import { UnplacedChannels } from '../components/UnplacedChannels';

const space = (id: string, name: string) => ({ id, name }) as never;
const spaces = [space('s1', 'Default'), space('s2', 'Second')];
const channel = (id: string, name: string) => ({ id, name, platform: 'slack', env: 'live', externalId: id });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('UnplacedChannels', () => {
  it('shows nothing when every channel is in a space', async () => {
    unplaced.mockResolvedValue({ channels: [] });
    const { container } = render(<UnplacedChannels spaces={spaces} defaultSpaceId="s1" onMoved={vi.fn()} />);
    await waitFor(() => expect(unplaced).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('lists a channel with the space the person is working in preselected, and moves it there', async () => {
    unplaced.mockResolvedValueOnce({ channels: [channel('c1', 'general')] }).mockResolvedValueOnce({ channels: [] });
    assign.mockResolvedValue({});
    const onMoved = vi.fn();
    render(<UnplacedChannels spaces={spaces} defaultSpaceId="s2" onMoved={onMoved} />);
    const select = (await screen.findByLabelText('Space for general')) as HTMLSelectElement;
    expect(select.value).toBe('s2');
    fireEvent.click(screen.getByRole('button', { name: 'Add general to the space' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('c1', 's2', []));
    await waitFor(() => expect(onMoved).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('general')).toBeNull());
  });

  it('moves it to the space the person picks instead', async () => {
    unplaced.mockResolvedValue({ channels: [channel('c1', 'general')] });
    assign.mockResolvedValue({});
    render(<UnplacedChannels spaces={spaces} defaultSpaceId="s1" onMoved={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Space for general'), { target: { value: 's2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add general to the space' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('c1', 's2', []));
  });

  it('uses a space that is in the list when the working space is not one the person has joined', async () => {
    unplaced.mockResolvedValue({ channels: [channel('c1', 'general')] });
    assign.mockResolvedValue({});
    render(<UnplacedChannels spaces={spaces} defaultSpaceId="s9" onMoved={vi.fn()} />);
    const select = (await screen.findByLabelText('Space for general')) as HTMLSelectElement;
    expect(select.value).toBe('s1');
    fireEvent.click(screen.getByRole('button', { name: 'Add general to the space' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('c1', 's1', []));
  });

  it('sends the audience typed for a live channel', async () => {
    unplaced.mockResolvedValue({ channels: [channel('c1', 'general')] });
    assign.mockResolvedValue({});
    render(<UnplacedChannels spaces={spaces} defaultSpaceId="s1" onMoved={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Audience for general'), { target: { value: 'Partners, Ops' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add general to the space' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('c1', 's1', ['Partners', 'Ops']));
  });

  it('says so in plain words when the move fails, and keeps the channel listed', async () => {
    unplaced.mockResolvedValue({ channels: [channel('c1', 'general')] });
    assign.mockRejectedValue(new Error('Pick an audience for this channel.'));
    render(<UnplacedChannels spaces={spaces} defaultSpaceId="s1" onMoved={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add general to the space' }));
    expect(await screen.findByText('Pick an audience for this channel.')).toBeTruthy();
    expect(screen.getByText('general')).toBeTruthy();
  });
});
