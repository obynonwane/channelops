import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

const socialSignIn = vi.fn();
vi.mock('../lib/api', () => ({ auth: { socialSignIn: (...a: unknown[]) => socialSignIn(...a) } }));

import { SocialButton } from '../components/AuthShell';

const original = window.location;
let assigned = '';

beforeEach(() => {
  vi.clearAllMocks();
  assigned = '';
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      origin: 'https://app.example.com',
      set href(v: string) {
        assigned = v;
      },
    },
  });
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: original });
});

describe('SocialButton', () => {
  it('asks the api for the provider address with a POST, then goes there', async () => {
    socialSignIn.mockResolvedValueOnce({ url: 'https://accounts.google.com/o/oauth2/auth?x=1' });
    render(<SocialButton provider="google" label="Google" icon={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));
    await waitFor(() => expect(assigned).toBe('https://accounts.google.com/o/oauth2/auth?x=1'));
    expect(socialSignIn).toHaveBeenCalledWith('google', 'https://app.example.com/dashboard');
  });

  it('shows a plain message and stays put when the api cannot start the sign-in', async () => {
    socialSignIn.mockRejectedValueOnce(new Error('Provider not found'));
    render(<SocialButton provider="google" label="Google" icon={null} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));
    await waitFor(() => expect(screen.getByText(/could not start/i)).toBeTruthy());
    expect(assigned).toBe('');
  });
});
