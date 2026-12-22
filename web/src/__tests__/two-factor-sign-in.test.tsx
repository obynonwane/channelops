import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const push = vi.fn();
const signIn = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../lib/api', () => ({
  auth: { signIn: (...a: unknown[]) => signIn(...a), signUp: vi.fn(), socialSignIn: vi.fn() },
}));

import SignInPage from '../app/(auth)/sign-in/page';

function submit(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: 'ada@x.com' } });
  fireEvent.change(container.querySelector('input[type="password"]')!, { target: { value: 'Pass-1234' } });
  fireEvent.submit(container.querySelector('form')!);
}

beforeEach(() => vi.clearAllMocks());

describe('sign-in with two-factor', () => {
  it('sends a member who has two-factor to the code page', async () => {
    signIn.mockResolvedValue({ twoFactorRedirect: true });
    const { container } = render(<SignInPage />);
    submit(container);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/security/mfa'));
  });

  it('sends everyone else to the dashboard', async () => {
    signIn.mockResolvedValue({ user: { id: 'u-1' } });
    const { container } = render(<SignInPage />);
    submit(container);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByText(/code/i)).toBeNull();
  });
});
