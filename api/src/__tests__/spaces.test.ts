import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── fixtures ──────────────────────────────────────────────────────────────────

const ORG_ID = 'org-1';
const USER_ID = '11111111-1111-4111-8111-000000000001';
const OTHER_ORG_ID = 'org-2';

const mockSpace = {
  id: '11111111-1111-4111-8111-111111111111',
  orgId: ORG_ID,
  name: 'Default Space',
  description: 'A test space',
  status: 'active',
  approvalMode: false,
  createdAt: new Date(),
  archivedAt: null,
  archivedBy: null,
  emailDomainId: null,
  emailFromAddress: '',
  emailFromName: '',
};

const mockSpace2 = {
  ...mockSpace,
  id: '22222222-2222-4222-8222-222222222222',
  orgId: OTHER_ORG_ID,
  name: 'Other Org Space',
};

// ── mock DB ───────────────────────────────────────────────────────────────────

const db = {
  query: {
    spaces: { findFirst: vi.fn(), findMany: vi.fn() },
    spaceMembers: { findFirst: vi.fn(), findMany: vi.fn(), with: vi.fn() },
    users: { findFirst: vi.fn(), findMany: vi.fn() },
    channels: { findMany: vi.fn() },
    announcements: { findFirst: vi.fn() },
    orgEmailDomains: { findFirst: vi.fn() },
  },
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  orderBy: vi.fn().mockReturnThis(),
  ne: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockReturnThis(),
  onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
  returning: vi.fn(),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  delete: vi.fn().mockReturnThis(),
};

vi.mock('../database.js', () => ({ getDb: () => db }));

vi.mock('../repositories/space-join-requests.js', () => ({
  summariseSpaces: vi.fn().mockResolvedValue(new Map()),
  listMyPendingRequests: vi.fn().mockResolvedValue([]),
  listAdderNames: vi.fn().mockResolvedValue(new Map()),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', ORG_ID);
    c.set('userId', USER_ID);
    c.set('orgRole', 'org_owner');
    await next();
  }),
}));

vi.mock('../repositories/spaces.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  countSpacesForUser: vi.fn().mockResolvedValue(2),
  isInActiveSpace: vi.fn().mockResolvedValue(true),
  listActiveSpacesPage: vi.fn(),
  createSpace: vi.fn(),
  getSpace: vi.fn(),
}));

// ── build app ─────────────────────────────────────────────────────────────────

async function buildApp() {
  const { spacesRoute } = await import('../routes/spaces.js');
  const app = new Hono();
  app.route('/api/spaces', spacesRoute);
  return app;
}

// ── GET /api/spaces/directory ─────────────────────────────────────────────────

async function inDirectory(found: (typeof mockSpace)[]) {
  const { listActiveSpacesPage } = await import('../repositories/spaces.js');
  vi.mocked(listActiveSpacesPage).mockResolvedValueOnce({
    rows: found.map((space) => ({ ...space, sortKey: space.createdAt.toISOString() })),
    total: found.length,
  } as never);
}

describe('GET /api/spaces/directory', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns all active org spaces with isMember flag', async () => {
    await inDirectory([mockSpace]);
    db.query.spaceMembers.findMany.mockResolvedValueOnce([{ spaceId: mockSpace.id }]);

    const app = await buildApp();
    const res = await app.request('/api/spaces/directory');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { spaces: Array<{ id: string; isMember: boolean }> };
    expect(body.spaces).toHaveLength(1);
    expect(body.spaces[0]!.id).toBe(mockSpace.id);
    expect(body.spaces[0]!.isMember).toBe(true);
  });

  it('returns isMember=false for spaces the user has not joined', async () => {
    await inDirectory([mockSpace]);
    db.query.spaceMembers.findMany.mockResolvedValueOnce([]);

    const app = await buildApp();
    const res = await app.request('/api/spaces/directory');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { spaces: Array<{ isMember: boolean }> };
    expect(body.spaces[0]!.isMember).toBe(false);
  });
});

// ── POST /api/spaces/:id/join ─────────────────────────────────────────────────

describe('POST /api/spaces/:id/join', () => {
  beforeEach(() => vi.clearAllMocks());

  it('joins a space successfully', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(mockSpace);
    db.insert.mockReturnThis();
    db.values.mockReturnThis();
    db.onConflictDoNothing.mockResolvedValue(undefined);

    const app = await buildApp();
    const res = await app.request(`/api/spaces/${mockSpace.id}/join`, { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('is idempotent — calling join twice does not error', async () => {
    db.query.spaces.findFirst.mockResolvedValue(mockSpace);
    db.insert.mockReturnThis();
    db.values.mockReturnThis();
    db.onConflictDoNothing.mockResolvedValue(undefined);

    const app = await buildApp();
    await app.request(`/api/spaces/${mockSpace.id}/join`, { method: 'POST' });
    const res = await app.request(`/api/spaces/${mockSpace.id}/join`, { method: 'POST' });
    expect(res.status).toBe(200);
  });

  it('returns 404 when space belongs to another org', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(null);

    const app = await buildApp();
    const res = await app.request(`/api/spaces/${mockSpace2.id}/join`, { method: 'POST' });
    expect(res.status).toBe(404);
  });
});

// ── POST /api/spaces/:id/leave ────────────────────────────────────────────────

describe('POST /api/spaces/:id/leave', () => {
  beforeEach(() => vi.clearAllMocks());

  it('removes membership successfully', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(mockSpace);
    db.delete.mockReturnThis();
    db.where.mockResolvedValue(undefined);

    const app = await buildApp();
    const res = await app.request(`/api/spaces/${mockSpace.id}/leave`, { method: 'POST' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 when space does not belong to this org', async () => {
    db.query.spaces.findFirst.mockResolvedValueOnce(null);

    const app = await buildApp();
    const res = await app.request(`/api/spaces/${mockSpace2.id}/leave`, { method: 'POST' });
    expect(res.status).toBe(404);
  });
});
