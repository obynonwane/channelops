import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const cancel = vi.fn();
const unschedule = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  announcements: { cancel: (...a: unknown[]) => cancel(...a), unschedule: (...a: unknown[]) => unschedule(...a) },
}));

import { ScheduledActions } from '../app/(app)/announcements/[id]/scheduled-actions';

const onStopped = vi.fn();
const onEdit = vi.fn();
const show = (disabled = false) =>
  render(<ScheduledActions id="a1" disabled={disabled} title={undefined} onStopped={onStopped} onEdit={onEdit} />);

beforeEach(() => {
  for (const fn of [cancel, unschedule, onStopped, onEdit]) fn.mockReset();
  cancel.mockResolvedValue({ status: 'cancelled' });
  unschedule.mockResolvedValue({ status: 'draft' });
});
afterEach(cleanup);

describe('scheduled announcement actions', () => {
  it('asks before it stops the message, and says it will not be sent', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Stop sending' }));
    expect(screen.getByText('This message will not be sent.')).toBeTruthy();
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, stop sending' }));
    await waitFor(() => expect(onStopped).toHaveBeenCalled());
    expect(cancel).toHaveBeenCalledWith('a1');
  });

  it('keeps the message scheduled when the person changes their mind', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Stop sending' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it scheduled' }));
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('takes the message back to a draft and opens it', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(onEdit).toHaveBeenCalled());
    expect(unschedule).toHaveBeenCalledWith('a1');
  });

  it('shows the error and stays put when the change fails', async () => {
    unschedule.mockRejectedValue(new Error('Only scheduled announcements can be edited'));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByText('Only scheduled announcements can be edited')).toBeTruthy();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('is disabled for someone who may not send', () => {
    show(true);
    expect((screen.getByRole('button', { name: 'Edit' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Stop sending' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
