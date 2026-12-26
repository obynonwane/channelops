/** POST /connectors/telegram/invite refuses a Space that is not the organisation's, and records who made the invite. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { resolveAddRequest, createInviteSession, getUserContact } = vi.hoisted(() => ({
  resolveAddRequest: vi.fn(),
  createInviteSession: vi.fn().mockReturnValue('code-1'),
  getUserContact: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findConnectionForPlatform: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserContact,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', 'org_owner');
    await next();
  },
}));
vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAddRequest,
}));
vi.mock('../services/telegram-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSharedBotInfo: vi.fn().mockResolvedValue({ id: 1, username: 'TestBot' }),
  createInviteSession,
}));

const { telegramRoute } = await import('../routes/connectors/telegram.js');
const app = new Hono().route('/t', telegramRoute);

const invite = (body: object) =>
  app.request('/t/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audiences: ['Partners'], ...body }),
  });

const SPACE = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  createInviteSession.mockReturnValue('code-1');
  resolveAddRequest.mockImplementation(async (_db: unknown, _caller: unknown, body: { spaceId?: string }) => ({
    ok: true,
    placement: { spaceId: body.spaceId ?? SPACE, assignedBy: 'user-1', audienceIds: ['aud-1'] },
  }));
  getUserContact.mockResolvedValue({ email: 'op@example.com' });
});

describe('POST /invite with a Space', () => {
  it('refuses a caller who cannot add to that Space and creates no invite', async () => {
    resolveAddRequest.mockResolvedValueOnce({
      error: 'You do not have access to add channels to that Space.',
      status: 403,
    });
    const res = await invite({ spaceId: SPACE });
    expect(res.status).toBe(403);
    expect(createInviteSession).not.toHaveBeenCalled();
  });

  it('refuses a Space that is not the organisation’s and creates no invite', async () => {
    resolveAddRequest.mockResolvedValueOnce({ ok: false, error: 'Space not found', status: 404 });
    const res = await invite({ spaceId: SPACE });
    expect(res.status).toBe(404);
    expect(createInviteSession).not.toHaveBeenCalled();
  });

  it('accepts the organisation’s Space and passes the Space and the user to the invite', async () => {
    const res = await invite({ spaceId: SPACE });
    expect(res.status).toBe(200);
    expect(createInviteSession).toHaveBeenCalledWith('org-1', SPACE, 'op@example.com', 'user-1', ['aud-1']);
  });

  it('falls back to the caller’s default Space when none is named', async () => {
    const res = await invite({});
    expect(res.status).toBe(200);
    expect(resolveAddRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orgId: 'org-1' }),
      expect.objectContaining({ spaceId: undefined }),
    );
  });
});
