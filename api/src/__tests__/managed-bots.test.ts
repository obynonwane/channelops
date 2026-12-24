import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { listPending, create, list, cancel, send } = vi.hoisted(() => ({
  listPending: vi.fn(),
  create: vi.fn(),
  list: vi.fn(),
  cancel: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-123');
    c.set('userId', 'user-456');
    await next();
  },
}));
vi.mock('../middleware/space-access.js', () => ({
  requireConnectorAdmin: async (_c: unknown, next: () => Promise<void>) => next(),
}));
vi.mock('../repositories/managed-bot-requests.js', () => ({
  listPendingManagedBotRequests: listPending,
  createManagedBotRequest: create,
  listManagedBotRequests: list,
  cancelPendingManagedBotRequest: cancel,
}));
vi.mock('../repositories/orgs.js', () => ({ getOrg: async () => ({ name: 'Acme Corp' }) }));
vi.mock('../repositories/users.js', () => ({ getUserContact: async () => ({ name: 'Alice', email: 'a@acme.test' }) }));
vi.mock('../services/mailer.js', () => ({ sendEmail: send }));

const { managedBotsRoute } = await import('../routes/managed-bots.js');
const app = new Hono().route('/api/managed-bots', managedBotsRoute);
const post = (body: unknown) =>
  app.request('/api/managed-bots/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('ADMIN_NOTIFY_EMAIL', 'staff@example.test');
  listPending.mockResolvedValue([]);
  create.mockResolvedValue({ id: 'req-1' });
  send.mockResolvedValue(undefined);
});

describe('POST /api/managed-bots/request', () => {
  it('creates a Telegram request with a lower-case username and tells staff', async () => {
    const res = await post({ platform: 'telegram', botDisplayName: 'Acme Bot', botUsername: 'AcmeBot' });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ platform: 'telegram', botUsername: 'acmebot', orgId: 'org-123' }),
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'staff@example.test' }));
  });

  it('creates a Slack request that needs no username', async () => {
    const res = await post({ platform: 'slack', botDisplayName: 'Acme Slack' });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith({}, expect.objectContaining({ platform: 'slack', botUsername: '' }));
  });

  it('allows several open requests, but not the same name twice on one platform', async () => {
    listPending.mockResolvedValue([{ platform: 'slack', botDisplayName: 'Acme Slack' }]);
    expect((await post({ platform: 'slack', botDisplayName: 'acme slack ' })).status).toBe(409);
    expect((await post({ platform: 'slack', botDisplayName: 'Acme Slack EU' })).status).toBe(201);
    expect((await post({ platform: 'telegram', botDisplayName: 'Acme Slack', botUsername: 'acme_bot' })).status).toBe(
      201,
    );
  });

  it.each([
    [{ platform: 'telegram', botDisplayName: 'Acme', botUsername: 'acme' }],
    [{ platform: 'telegram', botDisplayName: 'A', botUsername: 'acme_bot' }],
    [{ platform: 'teams', botDisplayName: 'Acme' }],
    [{ botDisplayName: 'Acme' }],
  ])('refuses %j', async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('GET /api/managed-bots/my-requests', () => {
  it("lists the organisation's requests and no internal fields", async () => {
    list.mockResolvedValue([
      {
        id: 'r1',
        orgId: 'org-123',
        platform: 'slack',
        status: 'pending',
        botDisplayName: 'Acme Slack',
        botUsername: '',
        notes: '',
        adminNotes: '',
        requestedAt: new Date('2026-12-01'),
        fulfilledAt: null,
        encryptedToken: 'SECRET',
      },
    ]);
    const text = await (await app.request('/api/managed-bots/my-requests')).text();
    expect(text).toContain('Acme Slack');
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('org-123');
  });
});

describe('DELETE /api/managed-bots/my-requests/:id', () => {
  const id = '11111111-1111-4111-8111-111111111111';

  it('cancels an open request of the organisation', async () => {
    cancel.mockResolvedValue(true);
    const res = await app.request(`/api/managed-bots/my-requests/${id}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(cancel).toHaveBeenCalledWith({}, 'org-123', id);
  });

  it('answers 404 when there is nothing open to cancel', async () => {
    cancel.mockResolvedValue(false);
    expect((await app.request(`/api/managed-bots/my-requests/${id}`, { method: 'DELETE' })).status).toBe(404);
  });
});
