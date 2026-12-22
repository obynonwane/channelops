/** POST /connectors/telegram/invite refuses a Space that is not the organisation's, and records who made the invite. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { getSpace, createInviteSession, getUserContact, canManageSpace } = vi.hoisted(() => ({
  getSpace: vi.fn(),
  canManageSpace: vi.fn(),
  createInviteSession: vi.fn().mockReturnValue('code-1'),
  getUserContact: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findConnectionForPlatform: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repositories/spaces.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getSpace }));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserContact,
}));
vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canManageSpace,
  canOperateSpace: canManageSpace,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAudiences: async (_db: unknown, _org: unknown, _user: unknown, names: string[]) =>
    names.map((name) => ({ id: 'aud-1', name })),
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

beforeEach(() => {
  vi.clearAllMocks();
  createInviteSession.mockReturnValue('code-1');
  canManageSpace.mockResolvedValue(true);
  getUserContact.mockResolvedValue({ email: 'op@example.com' });
});

describe('POST /invite with a Space', () => {
  it('refuses a caller who cannot manage that Space and creates no invite', async () => {
    getSpace.mockResolvedValueOnce({ id: '11111111-1111-4111-8111-111111111111', orgId: 'org-1' });
    canManageSpace.mockResolvedValueOnce(false);
    const res = await invite({ spaceId: '11111111-1111-4111-8111-111111111111' });
    expect(res.status).toBe(403);
    expect(createInviteSession).not.toHaveBeenCalled();
  });

  it('refuses a Space that is not the organisation’s and creates no invite', async () => {
    getSpace.mockResolvedValueOnce(undefined);
    const res = await invite({ spaceId: '11111111-1111-4111-8111-111111111111' });
    expect(res.status).toBe(400);
    expect(createInviteSession).not.toHaveBeenCalled();
  });

  it('accepts the organisation’s Space and passes the Space and the user to the invite', async () => {
    getSpace.mockResolvedValueOnce({ id: '11111111-1111-4111-8111-111111111111', orgId: 'org-1' });
    const res = await invite({ spaceId: '11111111-1111-4111-8111-111111111111' });
    expect(res.status).toBe(200);
    expect(createInviteSession).toHaveBeenCalledWith(
      'org-1',
      '11111111-1111-4111-8111-111111111111',
      'op@example.com',
      'user-1',
      ['aud-1'],
    );
  });

  it('needs no Space check when none is named', async () => {
    const res = await invite({});
    expect(res.status).toBe(200);
    expect(getSpace).not.toHaveBeenCalled();
  });
});
