import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const update = vi.fn();
const remove = vi.fn();

vi.mock('../lib/api', () => ({
  announcements: {
    update: (...a: unknown[]) => update(...a),
    delete: (...a: unknown[]) => remove(...a),
  },
}));

import DraftControls from '../components/DraftControls';

const setup = () => {
  const onSaved = vi.fn();
  const onDeleted = vi.fn();
  render(
    <DraftControls id="a1" title="Upgrade night" source="We upgrade at 9." onSaved={onSaved} onDeleted={onDeleted} />,
  );
  return { onSaved, onDeleted };
};

beforeEach(() => {
  update.mockReset();
  remove.mockReset();
});

describe('DraftControls', () => {
  it('saves an edited title and message', async () => {
    update.mockResolvedValue({ announcement: {} });
    const { onSaved } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Upgrade tonight' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'We upgrade at 10.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith({ title: 'Upgrade tonight', source: 'We upgrade at 10.' }),
    );
    expect(update).toHaveBeenCalledWith('a1', { title: 'Upgrade tonight', source: 'We upgrade at 10.' });
  });

  it('does not save an empty title or message', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: '  ' } });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('shows the reason in plain words when saving fails, and stays open', async () => {
    update.mockRejectedValue(new Error('You need to be able to write drafts in this space to do this.'));
    const { onSaved } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('You need to be able to write drafts in this space to do this.')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('asks before deleting, and keeps the draft when told to keep it', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(screen.getByText('Delete this draft? This cannot be undone.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeTruthy();
  });

  it('deletes after the confirmation', async () => {
    remove.mockResolvedValue({ ok: true });
    const { onDeleted } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(remove).toHaveBeenCalledWith('a1');
  });

  it('shows why a delete failed', async () => {
    remove.mockRejectedValue(new Error('Only a draft can be deleted.'));
    const { onDeleted } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('Only a draft can be deleted.')).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
