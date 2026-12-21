import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const list = vi.fn();
const create = vi.fn();
const setForChannel = vi.fn();

vi.mock('../lib/api', () => ({
  audiences: {
    list: (...a: unknown[]) => list(...a),
    create: (...a: unknown[]) => create(...a),
    setForChannel: (...a: unknown[]) => setForChannel(...a),
  },
}));

import ChannelAudiences from '../components/ChannelAudiences';
import { filterByAudience } from '../lib/audience-filter';

const existing = [
  { id: 'a1', name: 'Validators', channelCount: 2 },
  { id: 'a2', name: 'Exchanges', channelCount: 1 },
];

beforeEach(() => {
  list.mockReset();
  create.mockReset();
  setForChannel.mockReset();
  list.mockResolvedValue({ audiences: existing });
  setForChannel.mockResolvedValue({ ok: true });
});

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Change audiences' }));

describe('ChannelAudiences', () => {
  it('shows the audiences of the channel', () => {
    render(<ChannelAudiences channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={vi.fn()} />);
    expect(screen.getByText('Validators')).toBeInTheDocument();
  });

  it('saves the chosen audiences, creating a new name first', async () => {
    create.mockResolvedValue({ audience: { id: 'a3', name: 'Partners' } });
    const onChanged = vi.fn();
    render(<ChannelAudiences channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={onChanged} />);
    open();
    const box = await screen.findByLabelText('Audience');
    fireEvent.change(box, { target: { value: 'Partners' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save audiences' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith('Partners');
    expect(setForChannel).toHaveBeenCalledWith('c1', ['a1', 'a3']);
  });

  it('keeps at least one audience', async () => {
    render(<ChannelAudiences channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={vi.fn()} />);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Validators' }));
    expect(screen.getByRole('button', { name: 'Save audiences' })).toBeDisabled();
  });

  it('says plainly when it cannot save', async () => {
    setForChannel.mockRejectedValue(new Error('down'));
    const onChanged = vi.fn();
    render(<ChannelAudiences channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={onChanged} />);
    open();
    await screen.findByLabelText('Audience');
    fireEvent.click(screen.getByRole('button', { name: 'Save audiences' }));
    expect(await screen.findByText('We could not save the audiences. Please try again.')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('filterByAudience', () => {
  const rows = [
    { id: 'c1', audiences: [{ id: 'a1', name: 'Validators' }] },
    {
      id: 'c2',
      audiences: [
        { id: 'a2', name: 'Exchanges' },
        { id: 'a1', name: 'Validators' },
      ],
    },
    { id: 'c3', audiences: [] },
  ];

  it('keeps every channel when no audience is chosen', () => {
    expect(filterByAudience(rows, '')).toHaveLength(3);
  });

  it('keeps the channels in the chosen audience', () => {
    expect(filterByAudience(rows, 'a1').map((r) => r.id)).toEqual(['c1', 'c2']);
    expect(filterByAudience(rows, 'a2').map((r) => r.id)).toEqual(['c2']);
  });
});
