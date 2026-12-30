import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { getPending, markFulfilled, markRejected, createConn, deleteConn, saveSlack, send, register, auditLog } =
  vi.hoisted(() => ({
    getPending: vi.fn(),
    markFulfilled: vi.fn(),
    markRejected: vi.fn(),
    createConn: vi.fn(),
    deleteConn: vi.fn(),
    saveSlack: vi.fn(),
    send: vi.fn(),
    register: vi.fn(),
    auditLog: vi.fn(),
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
  deletePlatformConnection: deleteConn,
}));
vi.mock('../services/slack-own-app.js', () => ({ saveOwnSlackApp: saveSlack }));
vi.mock('../services/telegram-connector.js', () => ({
  customBotMeta: () => ({}),
  newWebhookSecret: () => 'whs',
  registerCustomBotWebhook: register,
}));
vi.mock('../repositories/admin/admin-accounts.js', () => ({ appendAdminAudit: auditLog }));
vi.mock('../services/mailer.js', () => ({ sendEmail: send }));

const { adminManagedBotsRoute } = await import('../routes/admin-managed-bots.js');
const app = new Hono().route('/admin', adminManagedBotsRoute);
const post = (path: string, body: unknown) =>
  app.request(`/admin/managed-requests/req-1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const tg = { id: 'req-1', orgId: 'org-1', platform: 'telegram', botDisplayName: 'Acme Bot', botUsername: 'acmebot' };
const slack = { id: 'req-1', orgId: 'org-1', platform: 'slack', botDisplayName: 'Acme Slack', botUsername: '' };
const keys = { platform: 'slack', clientId: 'cid', clientSecret: 'cs', signingSecret: 'ss', adminNotes: 'Made it' };
const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({ json: async () => ({ ok: true, result: { username: 'acmebot' } }) });
  getPending.mockResolvedValue(tg);
  createConn.mockResolvedValue({ id: 'conn-1' });
  saveSlack.mockResolvedValue({ connectionId: 'conn-2' });
  register.mockResolvedValue(undefined);
  markFulfilled.mockResolvedValue(true);
  markRejected.mockResolvedValue(true);
  send.mockResolvedValue(undefined);
  auditLog.mockResolvedValue(undefined);
});

describe('fulfil a Telegram request', () => {
  it('checks the token with Telegram, creates the bot, marks it done and emails the customer', async () => {
    const res = await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL', adminNotes: 'Done' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, connectionId: 'conn-1', botUsername: 'acmebot' });
    expect(createConn).toHaveBeenCalledWith({}, expect.objectContaining({ orgId: 'org-1', platform: 'telegram' }));
    expect(markFulfilled).toHaveBeenCalledWith({}, 'req-1', expect.objectContaining({ adminNotes: 'Done' }));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: 'user@acme.test' }));
  });

  it('refuses a token Telegram rejects and creates nothing', async () => {
    fetchMock.mockResolvedValue({ json: async () => ({ ok: false }) });
    expect((await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL' })).status).toBe(400);
    expect(createConn).not.toHaveBeenCalled();
  });

  it('removes the bot again when its webhook cannot be set', async () => {
    register.mockRejectedValue(new Error('webhook failed'));
    expect((await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL' })).status).toBe(502);
    expect(deleteConn).toHaveBeenCalledWith({}, 'conn-1', 'org-1');
    expect(markFulfilled).not.toHaveBeenCalled();
  });
});

describe('fulfil a Slack request', () => {
  it('saves the app for the organisation under the requested name and tells the customer to install it', async () => {
    getPending.mockResolvedValue(slack);
    const res = await post('fulfil', keys);
    expect(res.status).toBe(200);
    expect(saveSlack).toHaveBeenCalledWith(
      {},
      'org-1',
      {
        name: 'Acme Slack',
        clientId: 'cid',
        clientSecret: 'cs',
        signingSecret: 'ss',
      },
      { reuse: false, managed: true },
    );
    expect(markFulfilled).toHaveBeenCalledWith({}, 'req-1', expect.objectContaining({ encryptedToken: null }));
    expect(send.mock.calls[0]?.[0].text).toContain('Install in Slack');
    expect(send.mock.calls[0]?.[0].text).not.toContain('ss');
  });

  it('refuses keys sent for a Telegram request', async () => {
    expect((await post('fulfil', keys)).status).toBe(400);
    expect(saveSlack).not.toHaveBeenCalled();
  });

  it('answers 404 when the request is not open any more', async () => {
    getPending.mockResolvedValue(undefined);
    expect((await post('fulfil', keys)).status).toBe(404);
  });
});

describe('reject', () => {
  it('marks it rejected and gives the customer the reason', async () => {
    getPending.mockResolvedValue(slack);
    expect((await post('reject', { adminNotes: 'Not possible now' })).status).toBe(200);
    expect(markRejected).toHaveBeenCalledWith({}, 'req-1', 'Not possible now');
    expect(send.mock.calls[0]?.[0].text).toContain('Not possible now');
  });

  it('needs a reason', async () => {
    expect((await post('reject', { adminNotes: '' })).status).toBe(400);
  });
});

describe('audit log', () => {
  it('records who fulfilled a request and which bot it became, without any key', async () => {
    getPending.mockResolvedValue(slack);
    await post('fulfil', keys);
    const entry = auditLog.mock.calls[0]?.[1];
    expect(entry).toMatchObject({
      action: 'managed_request.fulfil',
      targetType: 'managed_bot_request',
      targetId: 'req-1',
    });
    expect(entry.afterState).toMatchObject({ orgId: 'org-1', platform: 'slack', connectionId: 'conn-2' });
    expect(JSON.stringify(entry)).not.toContain('"ss"');
    expect(JSON.stringify(entry)).not.toContain('"cs"');
  });

  it('records a rejection with its reason', async () => {
    getPending.mockResolvedValue(slack);
    await post('reject', { adminNotes: 'Not possible now' });
    expect(auditLog.mock.calls[0]?.[1]).toMatchObject({ action: 'managed_request.reject' });
  });

  it('records nothing when the request was lost to another staff member', async () => {
    markFulfilled.mockResolvedValue(false);
    await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL' });
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('still finishes the request when the audit write fails', async () => {
    auditLog.mockRejectedValue(new Error('db down'));
    getPending.mockResolvedValue(slack);
    expect((await post('fulfil', keys)).status).toBe(200);
  });
});

describe('two staff finishing the same request', () => {
  it('removes the Slack app again and says so when the request was already taken', async () => {
    getPending.mockResolvedValue(slack);
    markFulfilled.mockResolvedValue(false);
    const res = await post('fulfil', keys);
    expect(res.status).toBe(409);
    expect(deleteConn).toHaveBeenCalledWith({}, 'conn-2', 'org-1');
    expect(send).not.toHaveBeenCalled();
  });

  it('removes the Telegram bot again when the request was already taken', async () => {
    markFulfilled.mockResolvedValue(false);
    const res = await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL' });
    expect(res.status).toBe(409);
    expect(deleteConn).toHaveBeenCalledWith({}, 'conn-1', 'org-1');
  });

  it('does not email when a reject lost the race', async () => {
    getPending.mockResolvedValue(slack);
    markRejected.mockResolvedValue(false);
    expect((await post('reject', { adminNotes: 'No' })).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });

  it('says Telegram could not be reached instead of failing', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    const res = await post('fulfil', { platform: 'telegram', botToken: '1234567890:ABCDefghIJKL' });
    expect(res.status).toBe(502);
    expect(createConn).not.toHaveBeenCalled();
  });
});
