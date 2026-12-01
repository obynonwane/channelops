import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── mock DB ───────────────────────────────────────────────────────────────────

const SPACE_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const DOMAIN_ID = '33333333-3333-4333-8333-333333333333';
const DOMAIN_OTHER = '99999999-9999-4999-8999-999999999999';

const mockSpace = {
  id: SPACE_ID,
  orgId: ORG_ID,
  name: 'Sales',
  emailDomainId: null,
  emailFromAddress: '',
  emailFromName: '',
};

const mockDomain = {
  id: DOMAIN_ID,
  orgId: ORG_ID,
  domain: 'mail.acme.com',
  status: 'verified',
};

let updateResult: unknown[] = [{ ...mockSpace, emailFromAddress: 'sales', emailFromName: 'Sales Team' }];

const updateChain = {
  set: vi.fn(),
  where: vi.fn(),
  returning: vi.fn(),
};
updateChain.set.mockReturnValue(updateChain);
updateChain.where.mockReturnValue(updateChain);
updateChain.returning.mockImplementation(() => Promise.resolve(updateResult));

const db = {
  query: {
    spaces: {
      findFirst: vi.fn(),
    },
    orgEmailDomains: {
      findFirst: vi.fn(),
    },
  },
  update: vi.fn(() => updateChain),
};

vi.mock('../database.js', () => ({ getDb: () => db }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_owner');
    await next();
  }),
}));
vi.mock('../repositories/spaces.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSpace: vi.fn(),
  listSpacesForUser: vi.fn(),
  createSpace: vi.fn(),
}));
vi.mock('../middleware/plan-limits.js', () => ({
  checkSpaceLimit: vi.fn(),
}));

// ── import after mocks ────────────────────────────────────────────────────────

import { spacesRoute } from '../routes/spaces.js';
import { getSpace } from '../repositories/spaces.js';

const app = new Hono();
app.route('/api/spaces', spacesRoute);

beforeEach(() => {
  vi.clearAllMocks();
  updateResult = [{ ...mockSpace, emailFromAddress: 'sales', emailFromName: 'Sales Team' }];
  updateChain.set.mockReturnValue(updateChain);
  updateChain.where.mockReturnValue(updateChain);
  updateChain.returning.mockResolvedValue(updateResult);
  (db.update as ReturnType<typeof vi.fn>).mockReturnValue(updateChain);
  vi.mocked(getSpace).mockResolvedValue(
    mockSpace as unknown as ReturnType<typeof getSpace> extends Promise<infer T> ? T : never,
  );
  db.query.orgEmailDomains.findFirst.mockResolvedValue(mockDomain);
});

// ── tests ─────────────────────────────────────────────────────────────────────

describe('PATCH /api/spaces/:id/email-sender', () => {
  it('updates emailFromAddress and emailFromName', async () => {
    const res = await app.request(`/api/spaces/${SPACE_ID}/email-sender`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailDomainId: DOMAIN_ID, emailFromAddress: 'sales', emailFromName: 'Sales Team' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { space: unknown };
    expect(body).toHaveProperty('space');
  });

  it('returns 404 when space not found', async () => {
    vi.mocked(getSpace).mockResolvedValue(
      undefined as unknown as ReturnType<typeof getSpace> extends Promise<infer T> ? T : never,
    );
    const res = await app.request(`/api/spaces/${SPACE_ID}/email-sender`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailFromAddress: 'sales' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 404 when domain belongs to a different org', async () => {
    db.query.orgEmailDomains.findFirst.mockResolvedValue(undefined);
    const res = await app.request(`/api/spaces/${SPACE_ID}/email-sender`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailDomainId: DOMAIN_OTHER }),
    });
    expect(res.status).toBe(404);
  });

  it('clears emailDomainId when set to null', async () => {
    updateResult = [{ ...mockSpace, emailDomainId: null, emailFromAddress: '' }];
    const res = await app.request(`/api/spaces/${SPACE_ID}/email-sender`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailDomainId: null }),
    });
    expect(res.status).toBe(200);
  });
});
