import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ApiConflict, announcements } from '../lib/api';
import { SendConfirmation } from '../components/SendConfirmation';

afterEach(() => vi.unstubAllGlobals());

describe('a send the server wants confirmed', () => {
  it('reaches the page as a conflict with the reason, not as "HTTP 409"', async () => {
    const body = { warning: 'x', volumeAnomaly: true, currentDayCount: 1, dailyAverage: 0, requiresConfirmation: true };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 409, statusText: 'Conflict', json: async () => body }),
    );
    const err = await announcements.submit('a1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiConflict);
    expect((err as ApiConflict).body.volumeAnomaly).toBe(true);
  });

  it('leaves other 409s as plain errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({
          ok: false,
          status: 409,
          statusText: 'Conflict',
          json: async () => ({ error: 'Already sent' }),
        }),
    );
    const err = await announcements.submit('a1').catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(ApiConflict);
    expect((err as Error).message).toBe('Already sent');
  });
});

describe('the confirmation panel', () => {
  it('explains an unusual number of sends in plain words and lets the sender go ahead', () => {
    const onConfirm = vi.fn();
    render(
      <SendConfirmation
        conflict={{ volumeAnomaly: true, currentDayCount: 40, dailyAverage: 8, requiresConfirmation: true }}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByText(/40 channels today/)).toBeTruthy();
    expect(screen.getByText(/about 8 a day/)).toBeTruthy();
    expect(screen.queryByText(/HTTP|force/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send anyway' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('explains a repeat of a recent title and can be cancelled', () => {
    const onCancel = vi.fn();
    render(
      <SendConfirmation
        conflict={{ conflictId: 'a0', requiresConfirmation: true }}
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByText(/same title went out in the last 30 minutes/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
