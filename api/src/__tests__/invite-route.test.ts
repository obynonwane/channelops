import { describe, it, expect, vi, beforeEach } from 'vitest';
import { chain } from './helpers/db-chain.js';

const getInviteByToken = vi.fn();
const acceptInvite = vi.fn();
const baFindFirst = vi.fn();
const usersFindFirst = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const signUpEmail = vi.fn();
const markInviteAccept = vi.fn();
const startSeatAllowance = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({
    query: { baUser: { findFirst: baFindFirst }, users: { findFirst: usersFindFirst } },
    insert,
    update,
  }),
}));
vi.mock('../repositories/team.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getInviteByToken,
  acceptInvite,
}));
vi.mock('../services/allowance.js', () => ({ startSeatAllowance }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { signUpEmail } }), markInviteAccept }));

const { inviteRoute } = await import('../routes/invite.js');

const future = new Date(Date.now() + 86_400_000);
const invite = (over: Record<string, unknown> = {}) => ({
  invite: {
    id: 'inv-1',
    email: 'new@example.com',
    orgId: 'org-1',
    orgRole: null,
    acceptedAt: null,
    declinedAt: null,
    expiresAt: future,
    ...over,
  },
  inviteSpaces: [{ spaceId: 's-1', role: 'operator' }],
  org: { name: 'Acme', displayName: null },
  inviter: { name: 'Dana' },
});
const post = (path: string, body: unknown) =>
  inviteRoute.request(`/tok${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const accept = { name: 'New Person', password: 'long-enough-password' };

beforeEach(() => {
  vi.clearAllMocks();
  insert.mockImplementation(() => chain(undefined).builder);
  update.mockImplementation(() => chain(undefined).builder);
});

describe('GET /api/invite/:token', () => {
  it('shows the invite details', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    const res = await inviteRoute.request('/tok');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { org: { name: string } }).org.name).toBe('Acme');
  });

  it('answers 404 for an unknown token and 410 for an expired or used invite', async () => {
    getInviteByToken.mockResolvedValueOnce(null);
    expect((await inviteRoute.request('/tok')).status).toBe(404);
    getInviteByToken.mockResolvedValueOnce(invite({ expiresAt: new Date(Date.now() - 1000) }));
    expect((await inviteRoute.request('/tok')).status).toBe(410);
    getInviteByToken.mockResolvedValueOnce(invite({ acceptedAt: new Date() }));
    expect((await inviteRoute.request('/tok')).status).toBe(410);
  });
});

describe('POST /api/invite/:token/accept', () => {
  it('creates the account and the app user for a new person, then joins the spaces', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    baFindFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'u-new', name: 'New Person' });
    const res = await post('/accept', accept);
    expect(res.status).toBe(200);
    expect(markInviteAccept).toHaveBeenCalledWith('new@example.com');
    expect(signUpEmail).toHaveBeenCalledWith({
      body: { name: 'New Person', firstName: '', lastName: '', email: 'new@example.com', password: accept.password },
    });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(acceptInvite).toHaveBeenCalledWith(expect.anything(), {
      inviteId: 'inv-1',
      userId: 'u-new',
      spaceAssignments: [{ spaceId: 's-1', role: 'operator' }],
    });
    expect(startSeatAllowance).toHaveBeenCalledWith(expect.anything(), 'org-1', 'u-new');
  });

  it('accepts the first and last name the invite page sends and signs up with the full name', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    baFindFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'u-new', name: 'Glory Adika' });
    const res = await post('/accept', { firstName: 'Glory', lastName: 'Adika', password: accept.password });
    expect(res.status).toBe(200);
    expect(signUpEmail).toHaveBeenCalledWith({
      body: {
        name: 'Glory Adika',
        firstName: 'Glory',
        lastName: 'Adika',
        email: 'new@example.com',
        password: accept.password,
      },
    });
  });

  it('uses the first and last name over name when a client sends both, and accepts a first name alone', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    baFindFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'u-new', name: 'x' });
    await post('/accept', { name: 'Bob', firstName: 'Robert', lastName: 'Smith', password: accept.password });
    expect(signUpEmail).toHaveBeenLastCalledWith({
      body: expect.objectContaining({ name: 'Robert Smith', firstName: 'Robert', lastName: 'Smith' }),
    });
    getInviteByToken.mockResolvedValueOnce(invite());
    baFindFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'u-new', name: 'x' });
    expect((await post('/accept', { firstName: 'Glory', password: accept.password })).status).toBe(200);
    expect(signUpEmail).toHaveBeenLastCalledWith({ body: expect.objectContaining({ name: 'Glory' }) });
  });

  it('rejects a missing or blank name', async () => {
    expect((await post('/accept', { password: accept.password })).status).toBe(400);
    expect((await post('/accept', { name: '   ', firstName: ' ', password: accept.password })).status).toBe(400);
    expect(getInviteByToken).not.toHaveBeenCalled();
  });

  it('refuses an email that already belongs to another workspace, creating nothing', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    baFindFirst.mockResolvedValueOnce({ id: 'u-1', name: 'Existing' });
    usersFindFirst.mockResolvedValueOnce({ id: 'u-1', orgId: 'org-other' });
    expect((await post('/accept', accept)).status).toBe(409);
    expect(insert).not.toHaveBeenCalled();
    expect(acceptInvite).not.toHaveBeenCalled();
    expect(startSeatAllowance).not.toHaveBeenCalled();
  });

  it('adds the app user when the sign-in account exists but the app user does not', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    baFindFirst.mockResolvedValueOnce({ id: 'u-1', name: 'Existing' });
    usersFindFirst.mockResolvedValueOnce(undefined);
    expect((await post('/accept', accept)).status).toBe(200);
    expect(signUpEmail).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledTimes(1);
    expect(acceptInvite).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: 'u-1' }));
  });

  it('rejects a short password before looking anything up', async () => {
    expect((await post('/accept', { name: 'x', password: 'short' })).status).toBe(400);
    expect(getInviteByToken).not.toHaveBeenCalled();
  });
});

describe('POST /api/invite/:token/decline', () => {
  it('records the decline with the reason', async () => {
    getInviteByToken.mockResolvedValueOnce(invite());
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect((await post('/decline', { reason: 'not me' })).status).toBe(200);
    const set = calls.find(([m]) => m === 'set')?.[1][0] as { declineReason: string | null; declinedAt: Date };
    expect(set.declineReason).toBe('not me');
    expect(set.declinedAt).toBeInstanceOf(Date);
  });

  it('answers 410 for an invite that was already declined or accepted, changing nothing', async () => {
    getInviteByToken.mockResolvedValueOnce(invite({ declinedAt: new Date() }));
    expect((await post('/decline', {})).status).toBe(410);
    getInviteByToken.mockResolvedValueOnce(invite({ acceptedAt: new Date() }));
    expect((await post('/decline', {})).status).toBe(410);
    expect(update).not.toHaveBeenCalled();
  });
});
