import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { create, cancel, logActivity } = vi.hoisted(() => ({ create: vi.fn(), cancel: vi.fn(), logActivity: vi.fn() }));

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
  listPendingManagedBotRequests: async () => [],
  createManagedBotRequest: create,
  listManagedBotRequests: async () => [],
  cancelPendingManagedBotRequest: cancel,
}));
vi.mock('../services/activity.js', () => ({ logActivity }));

const { managedBotsRoute } = await import('../routes/managed-bots.js');
const app = new Hono().route('/api/managed-bots', managedBotsRoute);

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue({ id: 'req-1' });
  cancel.mockResolvedValue(true);
  logActivity.mockResolvedValue(undefined);
});

describe('asking us to make a bot or app', () => {
  it('remembers who asked, so they are the one told how it went', async () => {
    const res = await app.request('/api/managed-bots/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'slack', botDisplayName: 'Acme Slack' }),
    });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith({}, expect.objectContaining({ orgId: 'org-123', requestedBy: 'user-456' }));
  });

  it('writes the request to the activity log', async () => {
    await app.request('/api/managed-bots/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'telegram', botDisplayName: 'Acme Bot', botUsername: 'acme_bot' }),
    });
    expect(logActivity).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orgId: 'org-123',
        actorId: 'user-456',
        action: 'managed_request.created',
        targetId: 'req-1',
      }),
    );
  });

  it('writes a cancelled request to the activity log', async () => {
    const id = '7b9b6a52-6f0e-4c6e-9d4e-3f4a1c2b5d6e';
    const res = await app.request(`/api/managed-bots/my-requests/${id}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(logActivity).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ actorId: 'user-456', action: 'managed_request.cancelled', targetId: id }),
    );
  });
});
