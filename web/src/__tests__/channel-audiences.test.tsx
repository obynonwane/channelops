import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState, type ComponentProps } from 'react';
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

/** Stands in for the Actions menu, which is what opens the editor in the channel table. */
function Harness(props: Omit<ComponentProps<typeof ChannelAudiences>, 'editing' | 'onDone'>) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setEditing(true)}>
        Change audiences
      </button>
      <ChannelAudiences {...props} editing={editing} onDone={() => setEditing(false)} />
    </>
  );
}

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Change audiences' }));

describe('ChannelAudiences', () => {
  it('shows the audiences of the channel', () => {
    render(<Harness channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={vi.fn()} />);
    expect(screen.getByText('Validators')).toBeInTheDocument();
  });

  it('saves the chosen audiences, creating a new name first', async () => {
    create.mockResolvedValue({ audience: { id: 'a3', name: 'Partners' } });
    const onChanged = vi.fn();
    render(<Harness channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={onChanged} />);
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
    render(<Harness channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={vi.fn()} />);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Validators' }));
    expect(screen.getByRole('button', { name: 'Save audiences' })).toBeDisabled();
  });

  it('says plainly when it cannot save', async () => {
    setForChannel.mockRejectedValue(new Error('down'));
    const onChanged = vi.fn();
    render(<Harness channelId="c1" audiences={[{ id: 'a1', name: 'Validators' }]} onChanged={onChanged} />);
    open();
    await screen.findByLabelText('Audience');
    fireEvent.click(screen.getByRole('button', { name: 'Save audiences' }));
    expect(await screen.findByText('We could not save the audiences. Please try again.')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('a test channel with no audience', () => {
  it('says there is no audience, and lets the audiences be saved empty', async () => {
    render(<Harness channelId="t1" env="test" audiences={[]} onChanged={vi.fn()} />);
    expect(screen.getByText('No audience')).toBeTruthy();
    fireEvent.click(screen.getByText('Change audiences'));
    expect((screen.getByText('Save audiences') as HTMLButtonElement).disabled).toBe(false);
  });
});
