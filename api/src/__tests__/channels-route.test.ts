import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── mocks ─────────────────────────────────────────────────────────────────────

const mockChannel = {
  id: 'ch-1',
  orgId: 'org-1',
  platform: 'slack',
  name: 'general',
  env: 'live',
  monitor: false,
  sendOnly: false,
  platformConnectionId: 'pc-1',
  partnerId: null,
};

const mockAssignment = { id: 'asgn-1', channelId: 'ch-1', spaceId: 'space-1', isPrimary: true, assignedBy: 'user-1' };

const channelsPage = vi.fn();
const assignChannelToSpace = vi.fn();

vi.mock('../repositories/channels.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  assignChannelToSpace,
  listChannelSpaceIds: async () => ['space-1'],
}));

const db = {
  query: {
    channels: { findFirst: vi.fn() },
    channelSpaceAssignments: { findFirst: vi.fn() },
    platformConnections: { findFirst: vi.fn() },
    orgs: { findFirst: vi.fn() },
    spaces: { findFirst: vi.fn() },
  },
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockReturnThis(),
  returning: vi.fn(),
};

vi.mock('../database.js', () => ({ getDb: () => db }));
vi.mock('../services/channel-list.js', () => ({ channelsPage, channelHealthOf: vi.fn() }));
vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canManageSpace: async () => true,
  canOperateSpace: async () => true,
  canSeeSpace: async () => true,
  resolveSpaceScope: async (_db: unknown, _caller: unknown, spaceId?: string) =>
    spaceId === 'hidden' ? undefined : spaceId ? { spaceIds: [spaceId] } : null,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

// ── helpers ───────────────────────────────────────────────────────────────────

async function buildApp() {
  const { channelsRoute } = await import('../routes/channels.js');
  const app = new Hono();
  app.route('/api/channels', channelsRoute);
  return app;
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/channels', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads a page of the whole organisation when no spaceId is given', async () => {
    channelsPage.mockResolvedValueOnce({ channels: [mockChannel], nextCursor: null, total: 1 });
    const app = await buildApp();
    const res = await app.request('/api/channels');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { channels: (typeof mockChannel)[]; total: number };
    expect(body.channels).toHaveLength(1);
    expect(body.total).toBe(1);
    expect(channelsPage).toHaveBeenCalledWith(
      expect.anything(),
      'org-1',
      { scope: null },
      expect.objectContaining({ limit: 50 }),
    );
  });

  it('reads the channels of one Space, with the filters, when spaceId is given', async () => {
    channelsPage.mockResolvedValueOnce({ channels: [], nextCursor: null, total: 0 });
    const app = await buildApp();
    await app.request('/api/channels?spaceId=space-1&q=ops&platform=slack&status=connected&limit=10');
    expect(channelsPage).toHaveBeenCalledWith(
      expect.anything(),
      'org-1',
      { scope: { spaceIds: ['space-1'] }, q: 'ops', platform: 'slack', status: 'connected' },
      { limit: 10, cursor: undefined, spaceId: 'space-1' },
    );
  });

  it('answers not found for a Space the caller cannot see, and 400 for a cursor it cannot read', async () => {
    const app = await buildApp();
    expect((await app.request('/api/channels?spaceId=hidden')).status).toBe(404);
    channelsPage.mockResolvedValueOnce('bad_cursor');
    expect((await app.request('/api/channels?cursor=x')).status).toBe(400);
  });
});

describe('POST /api/channels/:channelId/assign', () => {
  beforeEach(() => vi.clearAllMocks());

  it('assigns a channel to a space', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1' });
    assignChannelToSpace.mockResolvedValueOnce(mockAssignment);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', isPrimary: true }),
    });
    expect(res.status).toBe(201);
  });
});

describe('PATCH /api/channels/:channelId', () => {
  beforeEach(() => vi.clearAllMocks());

  it('updates channel settings', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.returning.mockResolvedValueOnce([{ ...mockChannel, name: 'announcements', env: 'test' }]);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'announcements', env: 'test' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { channel: { name: string } };
    expect(body.channel.name).toBe('announcements');
  });

  it('returns 404 when channel not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-missing', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'updated' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 400 when env value is invalid', async () => {
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ env: 'production' }),
    });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/channels/:channelId', () => {
  beforeEach(() => vi.clearAllMocks());

  it('deletes a channel', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.where.mockResolvedValueOnce(undefined);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: boolean };
    expect(body.deleted).toBe(true);
  });

  it('returns 404 when channel not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-missing', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/channels/:channelId/spaces', () => {
  beforeEach(() => vi.clearAllMocks());

  it('assigns channel to an additional space', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1' });
    db.query.channelSpaceAssignments.findFirst.mockResolvedValueOnce(null);
    db.returning.mockResolvedValueOnce([mockAssignment]);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', isPrimary: false }),
    });
    expect(res.status).toBe(201);
  });

  it('returns 409 when already assigned', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.query.spaces.findFirst.mockResolvedValueOnce({ id: 'space-1' });
    db.query.channelSpaceAssignments.findFirst.mockResolvedValueOnce(mockAssignment);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', isPrimary: false }),
    });
    expect(res.status).toBe(409);
  });

  it('returns 404 when channel not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-missing/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', isPrimary: false }),
    });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/channels/:channelId/spaces/:spaceId', () => {
  beforeEach(() => vi.clearAllMocks());

  it('removes space assignment', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.query.channelSpaceAssignments.findFirst.mockResolvedValueOnce(mockAssignment);
    db.where.mockResolvedValueOnce(undefined);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/spaces/space-1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: boolean };
    expect(body.deleted).toBe(true);
  });

  it('returns 404 when assignment not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.query.channelSpaceAssignments.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/spaces/space-missing', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/channels/:channelId/onboarding-kit', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns Slack onboarding kit', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(mockChannel);
    db.query.platformConnections.findFirst.mockResolvedValueOnce({ id: 'pc-1', meta: {} });
    db.query.orgs.findFirst.mockResolvedValueOnce({ name: 'Acme', displayName: 'Acme Corp' });
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/onboarding-kit');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { platform: string; body: string };
    expect(body.platform).toBe('slack');
    expect(body.body).toContain('Acme Corp');
  });

  it('returns 404 when channel not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-missing/onboarding-kit');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/channels/:id/effectiveness', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns effectiveness score', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce({ id: 'ch-1' });
    // Two sequential select().from().where() chains
    let callCount = 0;
    db.where.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.resolve([{ total: 10, delivered: 8, failed: 2 }]);
      return Promise.resolve([{ confirmed: 6 }]);
    });
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/effectiveness');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { score: number; deliveredRate: number };
    expect(body.score).toBeGreaterThanOrEqual(0);
    expect(body.score).toBeLessThanOrEqual(100);
  });

  it('returns 404 when channel not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-missing/effectiveness');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/channels/:id/reset-circuit', () => {
  beforeEach(() => vi.clearAllMocks());

  it('resets the circuit breaker', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce({ id: 'ch-1' });
    db.where.mockResolvedValueOnce(undefined);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-1/reset-circuit', { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reset: boolean };
    expect(body.reset).toBe(true);
  });

  it('returns 404 when channel not found', async () => {
    db.query.channels.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/channels/ch-missing/reset-circuit', { method: 'POST' });
    expect(res.status).toBe(404);
  });
});
