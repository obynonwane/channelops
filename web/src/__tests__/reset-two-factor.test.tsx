import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const resetTwoFactor = vi.fn();
vi.mock('../lib/api', () => ({ team: { resetTwoFactor: (...a: unknown[]) => resetTwoFactor(...a) } }));

import { ResetTwoFactor } from '../components/ResetTwoFactor';

describe('reset two-factor on the Team page', () => {
  it('asks first, then resets and says what happens next', async () => {
    resetTwoFactor.mockResolvedValue({ ok: true });
    render(<ResetTwoFactor userId="u-2" name="Grace" />);
    fireEvent.click(screen.getByRole('button', { name: 'Reset two-factor' }));
    expect(resetTwoFactor).not.toHaveBeenCalled();
    expect(screen.getByText(/Reset two-factor sign-in for Grace\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    await waitFor(() => expect(resetTwoFactor).toHaveBeenCalledWith('u-2'));
    expect(await screen.findByText(/set it up again the next time they sign in/)).toBeTruthy();
  });

  it('shows the refusal as a sentence', async () => {
    resetTwoFactor.mockRejectedValue(new Error('Only the owner can reset the owner.'));
    render(<ResetTwoFactor userId="u-1" name="Ada" />);
    fireEvent.click(screen.getByRole('button', { name: 'Reset two-factor' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, reset' }));
    expect(await screen.findByText('Only the owner can reset the owner.')).toBeTruthy();
  });
});
