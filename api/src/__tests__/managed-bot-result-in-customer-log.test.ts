import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { getPending, markFulfilled, markRejected, createConn, logActivity, send } = vi.hoisted(() => ({
  getPending: vi.fn(),
  markFulfilled: vi.fn(),
  markRejected: vi.fn(),
  createConn: vi.fn(),
  logActivity: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/admin/managed-bots.js', () => ({
  getPendingManagedBotRequestForStaff: getPending,
  markManagedBotRequestFulfilled: markFulfilled,
  markManagedBotRequestRejected: markRejected,
  getNewestOrgUserContactForStaff: async () => ({ email: 'user@acme.test', name: 'Alice' }),
  getOrgNameForStaff: async () => 'Acme',
  listManagedBotRequestsPage: async () => ({ rows: [] }),
}));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: createConn,
  deletePlatformConnection: vi.fn(),
}));
vi.mock('../services/telegram-connector.js', () => ({
  customBotMeta: () => ({}),
  newWebhookSecret: () => 'whs',
  registerCustomBotWebhook: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repositories/admin/admin-accounts.js', () => ({ appendAdminAudit: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail: send }));
vi.mock('../services/activity.js', () => ({ logActivity }));

const { adminManagedBotsRoute } = await import('../routes/admin-managed-bots.js');
const app = new Hono().route('/admin', adminManagedBotsRoute);
const post = (path: string, body: unknown) =>
  app.request(`/admin/managed-requests/req-1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const request = {
  id: 'req-1',
  orgId: 'org-1',
  platform: 'telegram',
  botDisplayName: 'Acme Bot',
  botUsername: 'acmebot',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ json: async () => ({ ok: true, result: { username: 'acmebot' } }) }),
  );
  getPending.mockResolvedValue(request);
  createConn.mockResolvedValue({ id: 'conn-1' });
  markFulfilled.mockResolvedValue(true);
  markRejected.mockResolvedValue(true);
  logActivity.mockResolvedValue(undefined);
  send.mockResolvedValue(undefined);
});

describe('what the customer sees in their Audit log', () => {
  it('shows that the team finished the request, with no user', async () => {
    await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL', adminNotes: '' });
    expect(logActivity).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orgId: 'org-1',
        actorId: null,
        action: 'managed_request.fulfilled',
        targetType: 'managed_bot_request',
        targetId: 'req-1',
      }),
    );
  });

  it('shows that the team turned it down, with the reason the customer was given', async () => {
    await post('reject', { adminNotes: 'Name is taken' });
    expect(logActivity).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orgId: 'org-1',
        actorId: null,
        action: 'managed_request.rejected',
        metadata: expect.objectContaining({ reason: 'Name is taken' }),
      }),
    );
  });

  it('shows nothing when another staff member finished the request first', async () => {
    markRejected.mockResolvedValue(false);
    await post('reject', { adminNotes: 'Late' });
    expect(logActivity).not.toHaveBeenCalled();
  });
});
