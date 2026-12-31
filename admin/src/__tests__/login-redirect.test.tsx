import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import LoginPage from '../app/login/page';

const assign = vi.fn();

const passwordField = () => document.querySelector<HTMLInputElement>('input[type="password"]')!;

const realLocation = window.location;

beforeEach(() => {
  vi.resetAllMocks();
  Object.defineProperty(window, 'location', { value: { assign }, writable: true });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) }));
});

afterEach(() => {
  Object.defineProperty(window, 'location', { value: realLocation, writable: true });
});

describe('after a successful sign-in', () => {
  it('loads the page again, so the menu and banner of the signed-in layout appear', async () => {
    render(<LoginPage />);
    await userEvent.type(passwordField(), 'a-password');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/orgs'));
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the button off after success, so it cannot be pressed twice while the page loads', async () => {
    render(<LoginPage />);
    await userEvent.type(passwordField(), 'a-password');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: /sign in|signing in/i })).toBeDisabled();
  });
});
