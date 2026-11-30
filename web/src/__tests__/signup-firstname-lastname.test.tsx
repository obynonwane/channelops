/**
 * QA: firstName + lastName split across sign-up page, invite page, and api client.
 *
 * Verifies:
 * - Sign-up page renders two separate name fields (not a single "Your name" field)
 * - Both fields are required; both use correct autocomplete values
 * - Form submit calls auth.signUp(firstName, lastName, email, password)
 * - Invite page renders two separate name fields
 * - Invite accept calls invites.accept(token, { firstName, lastName, password })
 * - api.ts auth.signUp sends { firstName, lastName, email, password } in body
 * - api.ts invites.accept sends { firstName, lastName, password } in body
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useParams: () => ({ token: 'tok_abc123' }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [k: string]: unknown }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

// Mock AuthShell components so we render minimal DOM (no missing CSS vars etc.)
vi.mock('../components/AuthShell', () => ({
  AuthPage: ({ children }: { children: React.ReactNode }) => <div data-testid="auth-page">{children}</div>,
  SocialButton: () => <button type="button">Social</button>,
  Divider: () => <hr />,
  ErrorBanner: ({ message }: { message: string }) => (message ? <p role="alert">{message}</p> : null),
  PasswordInput: ({
    value,
    onChange,
    ...rest
  }: {
    value: string;
    onChange: (v: string) => void;
    [k: string]: unknown;
  }) => <input type="password" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />,
  GoogleIcon: () => null,
  MicrosoftIcon: () => null,
}));

const mockSignUp = vi.fn();
const mockAccept = vi.fn();
const mockGetInvite = vi.fn();

vi.mock('../lib/api', () => ({
  auth: { signUp: mockSignUp },
  invites: { get: mockGetInvite, accept: mockAccept },
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function renderSignUp() {
  const { default: SignUpPage } = await import('../app/(auth)/sign-up/page');
  return render(<SignUpPage />);
}

async function renderInvite(inviteData?: object) {
  mockGetInvite.mockResolvedValue(
    inviteData ?? {
      invite: { id: 'i1', email: 'ada@company.com', orgRole: null, expiresAt: '2099-01-01T00:00:00Z' },
      org: { name: "Ada's workspace" },
      inviter: { name: 'Bob' },
      spaces: [{ spaceId: 's1', name: 'Default', role: 'space_operator' }],
    },
  );
  const { default: InvitePage } = await import('../app/invite/[token]/page');
  const result = render(<InvitePage />);
  // Wait for invite details to load
  await waitFor(() => expect(screen.queryByText(/loading/i)).toBeNull());
  return result;
}

// ─── Sign-up page ─────────────────────────────────────────────────────────────

describe('SignUpPage — firstName + lastName fields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('renders "First name" and "Last name" labels — not "Your name"', async () => {
    await renderSignUp();
    expect(screen.getByText('First name')).toBeInTheDocument();
    expect(screen.getByText('Last name')).toBeInTheDocument();
    expect(screen.queryByText('Your name')).toBeNull();
  });

  it('renders two text inputs with correct autocomplete attributes', async () => {
    await renderSignUp();
    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const firstName = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name');
    const lastName = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name');
    expect(firstName).toBeDefined();
    expect(lastName).toBeDefined();
  });

  it('firstName and lastName inputs are both required', async () => {
    await renderSignUp();
    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const firstName = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name');
    const lastName = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name');
    expect(firstName?.required).toBe(true);
    expect(lastName?.required).toBe(true);
  });

  it('calls auth.signUp(firstName, lastName, email, password) on submit', async () => {
    mockSignUp.mockResolvedValue({});
    await renderSignUp();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const emInput = inputs.find(
      (i) => i.getAttribute('type') === 'email' || i.getAttribute('autocomplete') === 'email',
    )!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(emInput, 'ada@company.com');
    await userEvent.type(pwInput, 'secretpass');

    fireEvent.submit(screen.getByRole('button', { name: /create workspace/i }));

    await waitFor(() => expect(mockSignUp).toHaveBeenCalledOnce());
    expect(mockSignUp).toHaveBeenCalledWith('Ada', 'Lovelace', 'ada@company.com', 'secretpass');
  });

  it('redirects to /dashboard after successful sign-up', async () => {
    mockSignUp.mockResolvedValue({});
    await renderSignUp();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const emInput = inputs.find((i) => i.getAttribute('autocomplete') === 'email')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(emInput, 'ada@company.com');
    await userEvent.type(pwInput, 'secretpass');

    fireEvent.submit(screen.getByRole('button', { name: /create workspace/i }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'));
  });

  it('shows error banner when auth.signUp throws', async () => {
    mockSignUp.mockRejectedValue(new Error('Email already in use'));
    await renderSignUp();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const emInput = inputs.find((i) => i.getAttribute('autocomplete') === 'email')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(emInput, 'ada@company.com');
    await userEvent.type(pwInput, 'secretpass');

    fireEvent.submit(screen.getByRole('button', { name: /create workspace/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Email already in use'));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('does NOT call auth.signUp with a single "name" field', async () => {
    mockSignUp.mockResolvedValue({});
    await renderSignUp();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const emInput = inputs.find((i) => i.getAttribute('autocomplete') === 'email')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(emInput, 'ada@company.com');
    await userEvent.type(pwInput, 'secretpass');

    fireEvent.submit(screen.getByRole('button', { name: /create workspace/i }));

    await waitFor(() => expect(mockSignUp).toHaveBeenCalledOnce());
    // Legacy single-name call would be: signUp('Ada Lovelace', 'ada@company.com', 'secretpass')
    // Confirm the NEW 4-argument signature is what was called
    const [arg1, arg2, arg3, arg4] = mockSignUp.mock.calls[0]!;
    expect(arg1).toBe('Ada');
    expect(arg2).toBe('Lovelace');
    expect(arg3).toBe('ada@company.com');
    expect(arg4).toBe('secretpass');
  });
});

// ─── Invite page ─────────────────────────────────────────────────────────────

describe('InvitePage — firstName + lastName fields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('renders "First name" and "Last name" labels after invite loads', async () => {
    await renderInvite();
    expect(screen.getByText('First name')).toBeInTheDocument();
    expect(screen.getByText('Last name')).toBeInTheDocument();
    expect(screen.queryByText('Your name')).toBeNull();
  });

  it('firstName and lastName inputs have correct autocomplete values', async () => {
    await renderInvite();
    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const firstName = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name');
    const lastName = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name');
    expect(firstName).toBeDefined();
    expect(lastName).toBeDefined();
  });

  it('calls invites.accept(token, { firstName, lastName, password }) on submit', async () => {
    mockAccept.mockResolvedValue({ ok: true });
    await renderInvite();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(pwInput, 'mypassword');

    fireEvent.submit(screen.getByRole('button', { name: /accept invite/i }));

    await waitFor(() => expect(mockAccept).toHaveBeenCalledOnce());
    expect(mockAccept).toHaveBeenCalledWith('tok_abc123', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      password: 'mypassword',
    });
  });

  it('does NOT send { name } in the invite accept body', async () => {
    mockAccept.mockResolvedValue({ ok: true });
    await renderInvite();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(pwInput, 'mypassword');

    fireEvent.submit(screen.getByRole('button', { name: /accept invite/i }));

    await waitFor(() => expect(mockAccept).toHaveBeenCalledOnce());
    const body = mockAccept.mock.calls[0]![1] as Record<string, unknown>;
    expect(body).not.toHaveProperty('name');
    expect(body).toHaveProperty('firstName', 'Ada');
    expect(body).toHaveProperty('lastName', 'Lovelace');
  });

  it('redirects to /sign-in?invited=1 after successful accept', async () => {
    mockAccept.mockResolvedValue({ ok: true });
    await renderInvite();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(pwInput, 'mypassword');

    fireEvent.submit(screen.getByRole('button', { name: /accept invite/i }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/sign-in?invited=1'));
  });

  it('shows error when invites.accept rejects', async () => {
    mockAccept.mockRejectedValue(new Error('Token expired'));
    await renderInvite();

    const inputs = screen.getAllByRole<HTMLInputElement>('textbox');
    const fnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'given-name')!;
    const lnInput = inputs.find((i) => i.getAttribute('autocomplete') === 'family-name')!;
    const pwInput = document.querySelector<HTMLInputElement>('input[type="password"]')!;

    await userEvent.type(fnInput, 'Ada');
    await userEvent.type(lnInput, 'Lovelace');
    await userEvent.type(pwInput, 'mypassword');

    fireEvent.submit(screen.getByRole('button', { name: /accept invite/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Token expired'));
    expect(mockPush).not.toHaveBeenCalled();
  });
});

// ─── API client contract ──────────────────────────────────────────────────────
// Use vi.importActual to bypass the vi.mock('../lib/api', …) above and test
// the real implementation.

describe('api.ts contract — signUp and invites.accept bodies', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeFetch(json: unknown = {}) {
    return vi.fn().mockResolvedValue({
      ok: true,
      json: async () => json,
    } as unknown as Response);
  }

  it('auth.signUp sends { firstName, lastName, email, password } in request body', async () => {
    const mockFetch = makeFetch({ token: 'tok' });
    vi.stubGlobal('fetch', mockFetch);

    const { auth } = await vi.importActual<typeof import('../lib/api')>('../lib/api');
    await auth.signUp('Ada', 'Lovelace', 'ada@company.com', 'pass123').catch(() => {});

    expect(mockFetch).toHaveBeenCalledOnce();
    const [, init] = mockFetch.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@company.com',
      password: 'pass123',
    });
    expect(body).not.toHaveProperty('name');
  });

  it('auth.signUp does NOT send a combined "name" field', async () => {
    const mockFetch = makeFetch();
    vi.stubGlobal('fetch', mockFetch);

    const { auth } = await vi.importActual<typeof import('../lib/api')>('../lib/api');
    await auth.signUp('Jane', 'Doe', 'jane@co.com', 'pw').catch(() => {});

    expect(mockFetch).toHaveBeenCalledOnce();
    const [, init] = mockFetch.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).not.toHaveProperty('name');
  });

  it('invites.accept sends { firstName, lastName, password } in request body', async () => {
    const mockFetch = makeFetch({ ok: true });
    vi.stubGlobal('fetch', mockFetch);

    const { invites } = await vi.importActual<typeof import('../lib/api')>('../lib/api');
    await invites.accept('tok_xyz', { firstName: 'Bob', lastName: 'Smith', password: 'pw' }).catch(() => {});

    expect(mockFetch).toHaveBeenCalledOnce();
    const [, init] = mockFetch.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ firstName: 'Bob', lastName: 'Smith', password: 'pw' });
    expect(body).not.toHaveProperty('name');
  });

  it('auth.signUp hits /api/auth/sign-up/email with POST', async () => {
    const mockFetch = makeFetch();
    vi.stubGlobal('fetch', mockFetch);

    const { auth } = await vi.importActual<typeof import('../lib/api')>('../lib/api');
    await auth.signUp('Ada', 'L', 'x@y.com', 'pw').catch(() => {});

    const [url, init] = mockFetch.mock.calls[0]!;
    expect(String(url)).toContain('/api/auth/sign-up/email');
    expect((init as RequestInit).method).toBe('POST');
  });

  it('invites.accept hits /api/invite/:token/accept with POST', async () => {
    const mockFetch = makeFetch({ ok: true });
    vi.stubGlobal('fetch', mockFetch);

    const { invites } = await vi.importActual<typeof import('../lib/api')>('../lib/api');
    await invites.accept('my_token', { firstName: 'A', lastName: 'B', password: 'pw' }).catch(() => {});

    const [url, init] = mockFetch.mock.calls[0]!;
    expect(String(url)).toContain('/api/invite/my_token/accept');
    expect((init as RequestInit).method).toBe('POST');
  });
});
