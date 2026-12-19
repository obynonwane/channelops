import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── Shared mocks ────────────────────────────────────────────────────────────

const mockDb = {
  query: {
    managedBotRequests: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    orgs: {
      findFirst: vi.fn(),
    },
    users: {
      findFirst: vi.fn(),
    },
  },
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockReturnThis(),
  returning: vi.fn(),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  where: vi.fn().mockResolvedValue([]),
};

vi.mock('../database.js', () => ({ getDb: () => mockDb }));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-123');
    c.set('userId', 'user-456');
    await next();
  }),
}));

vi.mock('../db/index.js', () => ({
  managedBotRequests: { orgId: {}, status: {}, id: {}, requestedAt: {} },
  platformConnections: {},
  channels: {},
  orgs: { id: {}, name: {} },
  users: { id: {}, orgId: {}, createdAt: {} },
  encryptSecret: (v: string) => `enc:${v}`,
  decryptSecret: (v: string) => v.replace('enc:', ''),
}));

vi.mock('../services/mailer.js', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-789' }),
  deletePlatformConnection: vi.fn().mockResolvedValue(true),
  findConnectionForPlatform: vi.fn(),
  getTelegramConnectionAcrossOrgs: vi.fn(),
  renamePlatformConnectionWithMeta: vi.fn(),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'ch-abc' }),
}));

vi.mock('../routes/admin.js', () => ({
  verifyAdminSession: async (t: string) => t === 'valid-admin-token',
}));

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((a, b) => ({ eq: { a, b } })),
  and: vi.fn((...args) => ({ and: args })),
  desc: vi.fn((a) => ({ desc: a })),
}));

// ── App factory ─────────────────────────────────────────────────────────────

async function buildApp() {
  const { managedBotsRoute } = await import('../routes/managed-bots.js');
  const app = new Hono();
  app.route('/api/managed-bots', managedBotsRoute);
  return app;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function adminHeaders() {
  return { 'x-admin-token': 'valid-admin-token', 'Content-Type': 'application/json' };
}

function customerHeaders() {
  return { 'Content-Type': 'application/json' };
}

const pendingRequest = {
  id: 'req-001',
  orgId: 'org-123',
  status: 'pending',
  botDisplayName: 'Acme Bot',
  botUsername: 'acmebot',
  notes: '',
  adminNotes: '',
  requestedAt: new Date('2026-11-01'),
  fulfilledAt: null,
};

// ── Tests ───────────────────────────────────────────────────────────────────

describe('POST /api/managed-bots/request', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.returning.mockResolvedValue([{ id: 'req-001' }]);
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(null);
    mockDb.query.orgs.findFirst.mockResolvedValue({ name: 'Acme Corp' });
    mockDb.query.users.findFirst.mockResolvedValue({ email: 'user@acme.com', name: 'Alice' });
  });

  it('creates a request and returns 201', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/request', {
      method: 'POST',
      headers: customerHeaders(),
      body: JSON.stringify({ botDisplayName: 'Acme Bot', botUsername: 'AcmeBot' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; requestId: string };
    expect(body.ok).toBe(true);
    expect(body.requestId).toBe('req-001');
  });

  it('returns 409 if a pending request already exists', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(pendingRequest);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/request', {
      method: 'POST',
      headers: customerHeaders(),
      body: JSON.stringify({ botDisplayName: 'Acme Bot', botUsername: 'AcmeBot' }),
    });
    expect(res.status).toBe(409);
  });

  it('returns 400 for invalid username (no bot suffix)', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/request', {
      method: 'POST',
      headers: customerHeaders(),
      body: JSON.stringify({ botDisplayName: 'Acme', botUsername: 'acme_assistant' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing display name', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/request', {
      method: 'POST',
      headers: customerHeaders(),
      body: JSON.stringify({ botUsername: 'AcmeBot' }),
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/managed-bots/my-request', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns null when no request exists', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(null);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/my-request', { headers: customerHeaders() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { request: null };
    expect(body.request).toBeNull();
  });

  it('returns the most recent request', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(pendingRequest);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/my-request', { headers: customerHeaders() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { request: typeof pendingRequest };
    expect(body.request.status).toBe('pending');
    expect(body.request.botUsername).toBe('acmebot');
  });
});

describe('DELETE /api/managed-bots/my-request', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cancels a pending request', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(pendingRequest);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/my-request', { method: 'DELETE', headers: customerHeaders() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 when no pending request found', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(null);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/my-request', { method: 'DELETE', headers: customerHeaders() });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/managed-bots/admin/requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.query.managedBotRequests.findMany.mockResolvedValue([pendingRequest]);
    mockDb.query.orgs.findFirst.mockResolvedValue({ name: 'Acme Corp' });
  });

  it('returns pending requests for valid admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests', { headers: adminHeaders() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { requests: unknown[] };
    expect(body.requests).toHaveLength(1);
  });

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests');
    expect(res.status).toBe(401);
  });

  it('returns 401 for invalid admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests', {
      headers: { 'x-admin-token': 'wrong-token' },
    });
    expect(res.status).toBe(401);
  });
});

describe('POST /api/managed-bots/admin/requests/:id/fulfil', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mockFetch);
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(pendingRequest);
    mockDb.query.orgs.findFirst.mockResolvedValue({ name: 'Acme Corp' });
    mockDb.query.users.findFirst.mockResolvedValue({ email: 'user@acme.com', name: 'Alice' });
    mockFetch.mockResolvedValue({
      json: async () => ({ ok: true, result: { username: 'acmebot' } }),
    });
  });

  it('validates token with Telegram, creates connection, marks fulfilled', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/fulfil', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ botToken: '1234567890:ABCDefghIJKL', adminNotes: 'Done!' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; botUsername: string };
    expect(body.ok).toBe(true);
    expect(body.botUsername).toBe('acmebot');
    expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('api.telegram.org/bot1234567890'));
  });

  it("registers the bot's own webhook and does not create a placeholder channel", async () => {
    const { upsertChannel } = await import('../repositories/channels.js');
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/fulfil', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ botToken: '1234567890:ABCDefghIJKL', adminNotes: '' }),
    });
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(200);
    expect(body['channelId']).toBeUndefined();
    expect(upsertChannel).not.toHaveBeenCalled();
    const hook = mockFetch.mock.calls.find((c) => String(c[0]).includes('/setWebhook'));
    expect(String(hook?.[0])).toContain('bot1234567890:ABCDefghIJKL/setWebhook');
    expect(JSON.parse(String((hook?.[1] as RequestInit).body))['url']).toMatch(/\/webhooks\/telegram\/conn-789$/);
  });

  it('returns 400 if Telegram rejects the token', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: false }) });
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/fulfil', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ botToken: 'bad-token-1234567890', adminNotes: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 404 if request not found or not pending', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(null);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-999/fulfil', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ botToken: '1234567890:ABCDefghIJKL', adminNotes: '' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/fulfil', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botToken: '1234567890:ABCDefghIJKL', adminNotes: '' }),
    });
    expect(res.status).toBe(401);
  });
});

describe('POST /api/managed-bots/admin/requests/:id/reject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(pendingRequest);
    mockDb.query.users.findFirst.mockResolvedValue({ email: 'user@acme.com', name: 'Alice' });
  });

  it('marks request as rejected and emails customer', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/reject', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ adminNotes: 'Username already taken' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 400 if adminNotes is empty', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/reject', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ adminNotes: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 404 if request not found or not pending', async () => {
    mockDb.query.managedBotRequests.findFirst.mockResolvedValue(null);
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-999/reject', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ adminNotes: 'Not possible' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/managed-bots/admin/requests/req-001/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminNotes: 'reason' }),
    });
    expect(res.status).toBe(401);
  });
});
