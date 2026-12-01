import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getSpace = vi.fn();
const createInvite = vi.fn();
const sendInviteEmail = vi.fn();
const getOrg = vi.fn();
const getUserById = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../middleware/plan-limits.js', () => ({ checkSeatLimit: vi.fn() }));
vi.mock('../services/invite-email.js', () => ({ sendInviteEmail }));
vi.mock('../repositories/orgs.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getOrg }));
vi.mock('../repositories/users.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getUserById }));
vi.mock('../repositories/spaces.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getSpace }));
vi.mock('../repositories/team.js', async (importOriginal) => ({ ...(await importOriginal<object>()), createInvite }));

const { teamRoute } = await import('../routes/team.js');
const app = new Hono().route('/api/team', teamRoute);
const SPACE = '66666666-6666-4666-8666-666666666666';
const invite = (spaces: unknown[]) =>
  app.request('/api/team/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'new@example.com', spaces }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  getOrg.mockResolvedValue({ id: 'org-1', name: 'Acme', displayName: null, emailFromName: null });
  getUserById.mockResolvedValue({ name: 'Dana' });
  createInvite.mockResolvedValue({ id: 'inv-1' });
});

describe('POST /api/team/invite with spaces', () => {
  it("refuses a space that is not in the caller's organisation, creating no invite and sending no email", async () => {
    getSpace.mockResolvedValueOnce(undefined);
    const res = await invite([{ spaceId: SPACE, role: 'space_admin' }]);
    expect(res.status).toBe(404);
    expect(getSpace).toHaveBeenCalledWith(expect.anything(), SPACE, 'org-1');
    expect(createInvite).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it("creates the invite for the organisation's own spaces and names them in the email", async () => {
    getSpace.mockResolvedValueOnce({ id: SPACE, name: 'Ops' });
    const res = await invite([{ spaceId: SPACE, role: 'space_viewer' }]);
    expect(res.status).toBe(201);
    expect(createInvite).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orgId: 'org-1', spaceAssignments: [{ spaceId: SPACE, role: 'space_viewer' }] }),
    );
    expect(sendInviteEmail.mock.calls[0]?.[0]).toMatchObject({ spaces: [{ name: 'Ops', role: 'space_viewer' }] });
  });

  it('still invites someone with no spaces', async () => {
    expect((await invite([])).status).toBe(201);
    expect(getSpace).not.toHaveBeenCalled();
  });
});
