import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getSso = vi.fn();
const getMfaEnforcement = vi.fn();
const testSso = vi.fn();

vi.mock('../lib/api', () => ({
  auth: { session: () => Promise.resolve({ user: { id: 'u-1', name: 'Ada', email: 'a@x.com' } }) },
  twoFactor: { disable: vi.fn() },
  security: {
    getSso: (...a: unknown[]) => getSso(...a),
    getMfaEnforcement: (...a: unknown[]) => getMfaEnforcement(...a),
    testSso: (...a: unknown[]) => testSso(...a),
    setMfaEnforcement: vi.fn(),
    generateBackupCodes: vi.fn(),
    listScimTokens: () => Promise.resolve({ tokens: [] }),
    setSsoOnly: vi.fn(),
  },
}));

import SecurityPage from '../app/(app)/settings/security/page';
import { certificateState, testResultFromAddress } from '../lib/sso-status';

const DAY = 86_400_000;
const serviceProvider = { replyUrl: 'https://api.example.com/reply', identifier: 'https://api.example.com/id' };
const config = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  provider: 'saml',
  idpEntityId: 'e',
  idpMetadataUrl: null,
  idpSsoUrl: 'https://idp.example.com/sso',
  emailDomain: 'acme.test',
  emailDomainVerified: true,
  domainVerification: null,
  hasIdpMetadataXml: false,
  hasIdpCertificate: true,
  certificateExpiresAt: new Date(Date.now() + 200 * DAY).toISOString(),
  testedAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  getMfaEnforcement.mockResolvedValue({ mfaRequired: false, ssoOnly: false });
  window.history.pushState({}, '', '/settings/security');
});
afterEach(() => window.history.pushState({}, '', '/'));

describe('the SSO setup helpers', () => {
  it('warns from 30 days before the certificate expires, and after', () => {
    const now = Date.now();
    expect(certificateState(new Date(now + 31 * DAY).toISOString(), now)).toBe('fine');
    expect(certificateState(new Date(now + 29 * DAY).toISOString(), now)).toBe('expiring');
    expect(certificateState(new Date(now - DAY).toISOString(), now)).toBe('expired');
    expect(certificateState(null, now)).toBe('fine');
  });

  it('reads the test result from the address, and ignores anything else', () => {
    expect(testResultFromAddress('?sso=tested')).toBe('tested');
    expect(testResultFromAddress('?sso=failed')).toBe('failed');
    expect(testResultFromAddress('?sso=whatever')).toBeNull();
    expect(testResultFromAddress('')).toBeNull();
  });
});

describe('the SSO setup page', () => {
  it('shows the reply address and identifier, in plain words, even before SSO is set up', async () => {
    getSso.mockResolvedValue({ config: null, serviceProvider });
    render(<SecurityPage />);
    expect(await screen.findByText('https://api.example.com/reply')).toBeTruthy();
    expect(screen.getByText('https://api.example.com/id')).toBeTruthy();
    expect(screen.getByText(/Where your provider sends people back/)).toBeTruthy();
    expect(screen.getByText(/ends your ChannelOps session only/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Test connection' })).toBeNull();
  });

  it('keeps the SSO only switch off, and explains why, until a test has passed', async () => {
    getSso.mockResolvedValue({ config: config(), serviceProvider });
    render(<SecurityPage />);
    expect(await screen.findByText(/Turn on only after a test sign-in has passed/)).toBeTruthy();
    const label = screen.getByText('Email/password sign-in is allowed');
    expect((label.previousElementSibling as HTMLButtonElement).disabled).toBe(true);
  });

  it('lets the switch be used after a test has passed', async () => {
    getSso.mockResolvedValue({ config: config({ testedAt: '2026-12-20T10:00:00Z' }), serviceProvider });
    render(<SecurityPage />);
    const label = await screen.findByText('Email/password sign-in is allowed');
    expect((label.previousElementSibling as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/Turn on only after a test sign-in has passed/)).toBeNull();
  });

  it('warns when the certificate expires within 30 days, and when it has expired', async () => {
    getSso.mockResolvedValue({
      config: config({ certificateExpiresAt: new Date(Date.now() + 10 * DAY).toISOString() }),
      serviceProvider,
    });
    const { unmount } = render(<SecurityPage />);
    expect(await screen.findByText(/signs with expires on/)).toBeTruthy();
    unmount();
    getSso.mockResolvedValue({
      config: config({ certificateExpiresAt: new Date(Date.now() - 2 * DAY).toISOString() }),
      serviceProvider,
    });
    render(<SecurityPage />);
    expect(await screen.findByText(/signs with expired on/)).toBeTruthy();
    expect(screen.getByText(/cannot sign in with SSO until you save/)).toBeTruthy();
  });

  it('shows no warning for a certificate with plenty of time left', async () => {
    getSso.mockResolvedValue({ config: config(), serviceProvider });
    render(<SecurityPage />);
    await screen.findByRole('button', { name: 'Test connection' });
    expect(screen.queryByText(/signs with expire/)).toBeNull();
  });

  it('opens the provider when Test connection is pressed', async () => {
    getSso.mockResolvedValue({ config: config(), serviceProvider });
    testSso.mockResolvedValue({ url: 'https://idp.example.com/sso?x=1' });
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign, search: '' });
    render(<SecurityPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://idp.example.com/sso?x=1'));
    vi.unstubAllGlobals();
  });

  it('says plainly whether the test passed or failed', async () => {
    getSso.mockResolvedValue({ config: config({ testedAt: '2026-12-20T10:00:00Z' }), serviceProvider });
    window.history.pushState({}, '', '/settings/security?sso=tested');
    const { unmount } = render(<SecurityPage />);
    expect(await screen.findByText(/The test passed/)).toBeTruthy();
    unmount();
    window.history.pushState({}, '', '/settings/security?sso=failed');
    render(<SecurityPage />);
    expect(await screen.findByText(/The test did not pass/)).toBeTruthy();
  });

  it('removes the result from the address once read, so a refresh does not repeat it', async () => {
    getSso.mockResolvedValue({ config: config({ testedAt: '2026-12-20T10:00:00Z' }), serviceProvider });
    window.history.pushState({}, '', '/settings/security?sso=failed&keep=1');
    render(<SecurityPage />);
    await screen.findByText(/The test did not pass/);
    expect(window.location.search).toBe('?keep=1');
  });

  it('asks for the email domain to be proven before a test can run', async () => {
    getSso.mockResolvedValue({ config: config({ emailDomainVerified: false }), serviceProvider });
    render(<SecurityPage />);
    const button = (await screen.findByRole('button', { name: 'Test connection' })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText('Prove you own your email domain first.')).toBeTruthy();
  });
});
