import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── mock DB ───────────────────────────────────────────────────────────────────

const mockSpace = { id: '11111111-1111-4111-8111-111111111111', orgId: 'org-1', name: 'Default' };
const mockPartner = {
  id: 'partner-1',
  name: 'Acme Corp',
  orgId: 'org-1',
  spaceId: mockSpace.id,
  meta: { description: 'Integration partner', contactName: 'Jane', contactEmail: 'jane@acme.com', tags: [] },
  createdAt: new Date(),
  engagementStatus: 'active',
  lastContactedAt: null,
  preferredChannelId: null,
  contactVerificationSentAt: null,
};

const db = {
  query: {
    spaces: { findFirst: vi.fn() },
    partners: { findFirst: vi.fn(), findMany: vi.fn() },
    channels: { findMany: vi.fn() },
    partnerPortalTokens: { findFirst: vi.fn() },
    frequencyLog: { findMany: vi.fn() },
  },
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  leftJoin: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  groupBy: vi.fn().mockReturnThis(),
  orderBy: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockReturnThis(),
  returning: vi.fn(),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
};

const partnersPage = vi.fn();
vi.mock('../services/partner-list.js', () => ({ partnersPage: (...args: unknown[]) => partnersPage(...args) }));
vi.mock('../database.js', () => ({ getDb: () => db }));
vi.mock('../lib/space-access.js', () => ({
  callerOf: () => ({ orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' }),
  canSeeSpace: async () => true,
  canOperateSpace: async () => true,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    await next();
  }),
}));

// ── build app ─────────────────────────────────────────────────────────────────

async function buildApp() {
  const { partnersRoute } = await import('../routes/partners.js');
  const app = new Hono();
  app.route('/api/partners', partnersRoute);
  return app;
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/partners', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 400 when spaceId query param is missing', async () => {
    const app = await buildApp();
    const res = await app.request('/api/partners');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/spaceId/);
  });

  it('returns 404 when space does not belong to org', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request(`/api/partners?spaceId=${mockSpace.id}`);
    expect(res.status).toBe(404);
  });

  it('returns partners filtered by spaceId', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(mockSpace);
    partnersPage.mockResolvedValueOnce({
      items: [
        {
          id: mockPartner.id,
          name: mockPartner.name,
          meta: mockPartner.meta,
          createdAt: mockPartner.createdAt,
          engagementStatus: mockPartner.engagementStatus,
          lastContactedAt: null,
          channelCount: 2,
        },
      ],
      nextCursor: null,
      total: 1,
    });
    const app = await buildApp();
    const res = await app.request(`/api/partners?spaceId=${mockSpace.id}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { partners: { name: string }[] };
    expect(body.partners).toHaveLength(1);
    expect(body.partners[0]!.name).toBe('Acme Corp');
  });

  it('returns 500 when db throws', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(mockSpace);
    partnersPage.mockRejectedValueOnce(new Error('db failure'));
    const app = await buildApp();
    const res = await app.request(`/api/partners?spaceId=${mockSpace.id}`);
    expect(res.status).toBe(500);
  });
});

describe('POST /api/partners', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a partner in the specified space', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(mockSpace);
    db.returning.mockResolvedValueOnce([mockPartner]);
    const app = await buildApp();
    const res = await app.request('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: mockSpace.id, name: 'Acme Corp' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { partner: { name: string } };
    expect(body.partner.name).toBe('Acme Corp');
  });

  it('returns 404 when space does not belong to org', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: mockSpace.id, name: 'Acme Corp' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 400 when name is missing', async () => {
    const app = await buildApp();
    const res = await app.request('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: mockSpace.id }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 when spaceId is missing', async () => {
    const app = await buildApp();
    const res = await app.request('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Acme Corp' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 500 when db insert fails', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(mockSpace);
    db.returning.mockRejectedValueOnce(new Error('db failure'));
    const app = await buildApp();
    const res = await app.request('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId: mockSpace.id, name: 'Acme Corp' }),
    });
    expect(res.status).toBe(500);
  });
});

describe('DELETE /api/partners/:id', () => {
  beforeEach(() => vi.clearAllMocks());

  it('deletes a partner with no channels', async () => {
    db.query.partners.findFirst.mockResolvedValueOnce(mockPartner);
    db.query.channels.findMany.mockResolvedValueOnce([]);
    db.delete.mockReturnThis();
    db.where.mockResolvedValueOnce(undefined);
    const app = await buildApp();
    const res = await app.request('/api/partners/partner-1', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 400 when partner has channels', async () => {
    db.query.partners.findFirst.mockResolvedValueOnce(mockPartner);
    db.query.channels.findMany.mockResolvedValueOnce([{ id: 'ch-1' }]);
    const app = await buildApp();
    const res = await app.request('/api/partners/partner-1', { method: 'DELETE' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/channels/i);
  });

  it('returns 404 when partner not found', async () => {
    db.query.partners.findFirst.mockResolvedValueOnce(null);
    const app = await buildApp();
    const res = await app.request('/api/partners/nonexistent', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });
});
