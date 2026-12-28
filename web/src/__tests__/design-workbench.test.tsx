import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ update: vi.fn(), preview: vi.fn(), uploadImage: vi.fn() }));
vi.mock('../lib/email-designs-api', async (original) => ({
  ...(await original<typeof import('../lib/email-designs-api')>()),
  emailDesigns: api,
}));

import DesignWorkbench from '../components/DesignWorkbench';
import { newDesign } from '../lib/email-designs-api';

const design = {
  id: 'a',
  spaceId: 's1',
  name: 'Plain',
  content: newDesign(),
  createdBy: 'u',
  createdAt: '',
  updatedAt: '',
};

beforeEach(() => {
  vi.resetAllMocks();
  api.preview.mockResolvedValue({ html: '<p>x</p>', text: 'x', bytes: 1, warnings: [], tooLarge: false });
});

describe('editing one design', () => {
  it('has nothing to save until something changes, and saving clears the notice', async () => {
    const onSaved = vi.fn();
    api.update.mockResolvedValue({ design: { ...design, name: 'Launch' } });
    const { rerender } = render(<DesignWorkbench design={design} onSaved={onSaved} />);
    const save = screen.getByText('Save design') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByDisplayValue('Plain'), { target: { value: 'Launch ' } });
    expect(screen.getByText('You have changes that are not saved')).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.update.mock.calls[0]![1].name).toBe('Launch');
    rerender(<DesignWorkbench design={{ ...design, name: 'Launch' }} onSaved={onSaved} />);
    await waitFor(() => expect(screen.queryByText('You have changes that are not saved')).toBeNull());
  });

  it('shows the api’s plain message when saving fails, and keeps the changes', async () => {
    api.update.mockRejectedValue(
      new Error('A design with that name already exists in this Space. Choose another name.'),
    );
    render(<DesignWorkbench design={design} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByDisplayValue('Plain'), { target: { value: 'Taken' } });
    fireEvent.click(screen.getByText('Save design'));
    expect(await screen.findByText(/already exists in this Space/)).toBeTruthy();
    expect(screen.getByDisplayValue('Taken')).toBeTruthy();
  });

  it('shows the preview, and says so when it could not be made', async () => {
    api.preview.mockRejectedValue(new Error('The preview could not be made.'));
    render(<DesignWorkbench design={design} onSaved={vi.fn()} />);
    expect(await screen.findByText('The preview could not be made.')).toBeTruthy();
  });

  it('asks for the preview with the confirmation button when it is ticked', async () => {
    render(<DesignWorkbench design={design} onSaved={vi.fn()} />);
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText('Show the confirmation button'));
    await waitFor(() => expect(api.preview.mock.calls.at(-1)![0].ack).toBe(true));
  });
});
