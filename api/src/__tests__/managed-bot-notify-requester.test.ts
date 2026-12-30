import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { getPending, markFulfilled, markRejected, createConn, send, getContact, register } = vi.hoisted(() => ({
  getPending: vi.fn(),
  markFulfilled: vi.fn(),
  markRejected: vi.fn(),
  createConn: vi.fn(),
  send: vi.fn(),
  getContact: vi.fn(),
  register: vi.fn(),
}));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/admin/managed-bots.js', () => ({
  getPendingManagedBotRequestForStaff: getPending,
  markManagedBotRequestFulfilled: markFulfilled,
  markManagedBotRequestRejected: markRejected,
  getNewestOrgUserContactForStaff: async () => ({ email: 'newest@acme.test', name: 'Newest' }),
  getOrgNameForStaff: async () => 'Acme',
  listManagedBotRequestsPage: async () => ({ rows: [] }),
}));
vi.mock('../repositories/users.js', () => ({ getUserContact: getContact }));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: createConn,
  deletePlatformConnection: vi.fn(),
}));
vi.mock('../services/telegram-connector.js', () => ({
  customBotMeta: () => ({}),
  newWebhookSecret: () => 'whs',
  registerCustomBotWebhook: register,
}));
vi.mock('../repositories/admin/admin-accounts.js', () => ({ appendAdminAudit: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail: send }));

const { adminManagedBotsRoute } = await import('../routes/admin-managed-bots.js');
const app = new Hono().route('/admin', adminManagedBotsRoute);
const post = (path: string, body: unknown) =>
  app.request(`/admin/managed-requests/req-1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const base = { id: 'req-1', orgId: 'org-1', platform: 'telegram', botDisplayName: 'Acme Bot', botUsername: 'acmebot' };
const fulfil = { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL', adminNotes: 'Done' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ json: async () => ({ ok: true, result: { username: 'acmebot' } }) }),
  );
  createConn.mockResolvedValue({ id: 'conn-1' });
  markFulfilled.mockResolvedValue(true);
  markRejected.mockResolvedValue(true);
  register.mockResolvedValue(undefined);
  send.mockResolvedValue(undefined);
  getPending.mockResolvedValue({ ...base, requestedBy: 'user-asker' });
  getContact.mockResolvedValue({ id: 'user-asker', email: 'asker@acme.test', name: 'Asker', deactivatedAt: null });
});

describe('who is told how a bot request went', () => {
  it('the person who asked, even when a newer user has joined since', async () => {
    await post('fulfil', fulfil);
    expect(getContact).toHaveBeenCalledWith({}, 'org-1', 'user-asker');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'asker@acme.test' }));
  });

  it('the same person hears when the request is turned down', async () => {
    await post('reject', { adminNotes: 'Name is taken' });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'asker@acme.test' }));
  });

  it('the newest user, for an old request that has no requester', async () => {
    getPending.mockResolvedValue({ ...base, requestedBy: null });
    await post('fulfil', fulfil);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'newest@acme.test' }));
  });

  it('the newest user, when the person who asked has been deactivated', async () => {
    getContact.mockResolvedValue({
      id: 'user-asker',
      email: 'asker@acme.test',
      name: 'Asker',
      deactivatedAt: new Date(),
    });
    await post('fulfil', fulfil);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'newest@acme.test' }));
  });

  it('the newest user, when looking up the person who asked fails', async () => {
    getContact.mockRejectedValue(new Error('db down'));
    await post('fulfil', fulfil);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'newest@acme.test' }));
  });

  it('the newest user, when the person who asked has no email', async () => {
    getContact.mockResolvedValue({ id: 'user-asker', email: '', name: 'Asker', deactivatedAt: null });
    await post('fulfil', fulfil);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'newest@acme.test' }));
  });

  it('a failed email is logged and the request still finishes', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    send.mockRejectedValue(new Error('smtp down'));
    const res = await post('fulfil', fulfil);
    await new Promise((r) => setTimeout(r, 0));
    expect(res.status).toBe(200);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('request req-1'), 'Error');
    expect(JSON.stringify(log.mock.calls)).not.toContain('asker@acme.test');
    log.mockRestore();
  });
});
