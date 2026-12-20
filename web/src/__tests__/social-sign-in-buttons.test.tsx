import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../lib/api', () => ({
  auth: { signIn: vi.fn(), signUp: vi.fn(), socialSignIn: vi.fn() },
  invites: { accept: vi.fn() },
}));

import SignInPage from '../app/(auth)/sign-in/page';
import SignUpPage from '../app/(auth)/sign-up/page';

describe('social sign-in buttons', () => {
  it('offers Google and not Microsoft on the sign-in page', () => {
    render(<SignInPage />);
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    expect(screen.queryByText(/Microsoft/)).toBeNull();
  });

  it('offers Google and not Microsoft on the sign-up page', () => {
    render(<SignUpPage />);
    expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    expect(screen.queryByText(/Microsoft/)).toBeNull();
  });
});
