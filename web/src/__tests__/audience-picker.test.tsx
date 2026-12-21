import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const list = vi.fn();

vi.mock('../lib/api', () => ({
  audiences: { list: (...a: unknown[]) => list(...a) },
}));

import AudiencePicker from '../components/AudiencePicker';

let latest: string[] = [];

function Harness({ initial = [] as string[] }) {
  const [value, setValue] = useState(initial);
  latest = value;
  return <AudiencePicker value={value} onChange={setValue} />;
}

beforeEach(() => {
  list.mockReset();
  list.mockResolvedValue({
    audiences: [
      { id: 'a1', name: 'Validators', channelCount: 2 },
      { id: 'a2', name: 'RPC providers', channelCount: 1 },
    ],
  });
  latest = [];
});

describe('AudiencePicker', () => {
  it('suggests the audiences that exist and adds one as a chip when clicked', async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: 'Validators' }));
    expect(latest).toEqual(['Validators']);
    expect(screen.getByRole('button', { name: 'Remove Validators' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Validators' })).not.toBeInTheDocument();
  });

  it('adds a new name on Enter and says it will be created', async () => {
    render(<Harness />);
    await screen.findByRole('button', { name: 'Validators' });
    const box = screen.getByLabelText('Audience');
    fireEvent.change(box, { target: { value: 'Exchanges' } });
    expect(screen.getByText('New audience: it will be created.')).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(latest).toEqual(['Exchanges']);
  });

  it('does not add the same name twice, whatever its case', async () => {
    render(<Harness initial={['Validators']} />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    const box = screen.getByLabelText('Audience');
    fireEvent.change(box, { target: { value: 'validators' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(latest).toEqual(['Validators']);
  });

  it('asks for at least one audience while none is picked', async () => {
    render(<Harness />);
    expect(await screen.findByText('Pick at least one audience.')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'RPC providers' }));
    expect(screen.queryByText('Pick at least one audience.')).not.toBeInTheDocument();
  });

  it('removes a chip', async () => {
    render(<Harness initial={['Validators', 'Exchanges']} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Validators' }));
    expect(latest).toEqual(['Exchanges']);
  });

  it('still lets the person type a name when the list cannot be loaded', async () => {
    list.mockRejectedValue(new Error('down'));
    render(<Harness />);
    const box = screen.getByLabelText('Audience');
    fireEvent.change(box, { target: { value: 'Partners' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(latest).toEqual(['Partners']);
  });
});
