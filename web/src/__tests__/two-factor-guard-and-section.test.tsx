import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const replace = vi.fn();
const me = vi.fn();
const session = vi.fn();
const getMfaEnforcement = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => '/dashboard',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../lib/api', () => ({
  auth: { session: (...a: unknown[]) => session(...a), me: (...a: unknown[]) => me(...a) },
  security: {
    getMfaEnforcement: (...a: unknown[]) => getMfaEnforcement(...a),
    setMfaEnforcement: vi.fn(),
  },
  twoFactor: { disable: vi.fn() },
}));

import { AuthGuard } from '../components/AuthGuard';
import { TwoFactorSection } from '../components/TwoFactorSection';

beforeEach(() => {
  vi.clearAllMocks();
  session.mockResolvedValue({ user: { id: 'u-1', name: 'Ada', email: 'a@x.com', twoFactorEnabled: false } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
});

describe('the app shell when two-factor is required', () => {
  it('sends a member who must set it up to the setup page', async () => {
    me.mockResolvedValue({ orgRole: null, spaceChosen: true, twoFactorSetupRequired: true });
    render(
      <AuthGuard>
        <p>secret page</p>
      </AuthGuard>,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/two-factor-setup'));
    expect(screen.queryByText('secret page')).toBeNull();
  });
});

describe('the Security page two-factor section', () => {
  it('says what the requirement does in plain words and offers setup', async () => {
    getMfaEnforcement.mockResolvedValue({ mfaRequired: true, ssoOnly: false });
    render(<TwoFactorSection />);
    expect(await screen.findByText('Required')).toBeTruthy();
    expect(
      screen.getByText(/Sign-ins through Google or your company's identity provider follow that provider's own rules/),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: /Set up two-factor sign-in/ }).getAttribute('href')).toBe(
      '/two-factor-setup',
    );
    expect(screen.queryByText(/MFA/)).toBeNull();
  });

  it('shows that two-factor is on and does not offer to turn it off while it is required', async () => {
    getMfaEnforcement.mockResolvedValue({ mfaRequired: true, ssoOnly: false });
    session.mockResolvedValue({ user: { id: 'u-1', name: 'Ada', email: 'a@x.com', twoFactorEnabled: true } });
    render(<TwoFactorSection />);
    expect(await screen.findByText(/Two-factor sign-in is on for your account/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Turn off/ })).toBeNull();
  });
});
