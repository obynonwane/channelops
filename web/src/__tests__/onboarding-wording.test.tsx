import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../lib/api', () => ({ channels: { list: vi.fn().mockResolvedValue({ channels: [] }) } }));

import OnboardingPage from '../app/(app)/onboarding/page';

describe('onboarding connect step', () => {
  it('describes Telegram as adding our bot to the group, not a bot token', async () => {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText(/Right now/));
    fireEvent.click(screen.getByText(/Continue/));
    fireEvent.click(await screen.findByText('Telegram'));
    fireEvent.click(screen.getByText(/Continue/));
    await waitFor(() => expect(screen.getByText('Connect your first platform')).toBeTruthy());
    expect(screen.queryByText(/token/i)).toBeNull();
    expect(screen.getByText('Add our bot to your group, ready instantly')).toBeTruthy();
  });
});
