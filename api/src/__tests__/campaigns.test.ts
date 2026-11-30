/**
 * Campaigns integration tests — exercises the HTTP layer via app.fetch().
 *
 * Requires a live DATABASE_URL.
 * Creates a throwaway user/org/space in beforeAll and cleans everything up in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  campaigns,
  campaignAnnouncements,
  auditLog,
} from '../db/index.js';
import { eq, inArray } from 'drizzle-orm';

const TEST_EMAIL = `vitest-campaigns-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';

let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';
let createdCampaignId = '';

async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

async function apiPut(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiDelete(path: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'DELETE',
      headers: { Cookie: sessionCookie },
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Campaigns User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed in beforeAll').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;

  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser.orgId) });
    createdSpaceId = space?.id ?? '';
  }
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    // Clean up campaigns and campaign announcements
    const orgCampaigns = await db
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(eq(campaigns.orgId, appUser.orgId));
    if (orgCampaigns.length > 0) {
      await db.delete(campaignAnnouncements).where(
        inArray(
          campaignAnnouncements.campaignId,
          orgCampaigns.map((c) => c.id),
        ),
      );
    }
    await db.delete(campaigns).where(eq(campaigns.orgId, appUser.orgId));
    await db.delete(auditLog).where(eq(auditLog.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/campaigns', () => {
  it('returns 200 with campaigns array', async () => {
    const res = await apiGet('/api/campaigns');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { campaigns: unknown[] };
    expect(Array.isArray(body.campaigns)).toBe(true);
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/campaigns'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/campaigns', () => {
  it('creates a campaign and returns 201', async () => {
    expect(createdSpaceId, 'spaceId must be set from beforeAll').toBeTruthy();

    const res = await apiPost('/api/campaigns', {
      name: 'Q4 Campaign',
      description: 'Year-end push',
      spaceId: createdSpaceId,
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { campaign: { id: string; name: string; status: string } };
    expect(body.campaign.id).toBeTruthy();
    expect(body.campaign.name).toBe('Q4 Campaign');
    expect(body.campaign.status).toBe('draft');
    createdCampaignId = body.campaign.id;
  });

  it('returns 400 when name is missing', async () => {
    const res = await apiPost('/api/campaigns', {
      spaceId: createdSpaceId,
    });
    expect(res.status).toBe(400);
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'No auth', spaceId: createdSpaceId }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe('GET /api/campaigns?spaceId=', () => {
  it('filters by spaceId and returns the created campaign', async () => {
    const res = await apiGet(`/api/campaigns?spaceId=${createdSpaceId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { campaigns: { id: string }[] };
    const ids = body.campaigns.map((c) => c.id);
    expect(ids).toContain(createdCampaignId);
  });
});

describe('GET /api/campaigns/:id', () => {
  it('returns the campaign with an empty announcements list', async () => {
    const res = await apiGet(`/api/campaigns/${createdCampaignId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { campaign: { id: string; name: string }; announcements: unknown[] };
    expect(body.campaign.id).toBe(createdCampaignId);
    expect(body.campaign.name).toBe('Q4 Campaign');
    expect(Array.isArray(body.announcements)).toBe(true);
  });

  it('returns 404 for a non-existent id', async () => {
    const res = await apiGet('/api/campaigns/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/campaigns/:id', () => {
  it('updates the campaign name', async () => {
    const res = await apiPut(`/api/campaigns/${createdCampaignId}`, {
      name: 'Updated Campaign',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { campaign: { name: string } };
    expect(body.campaign.name).toBe('Updated Campaign');
  });

  it('updates the campaign status to active', async () => {
    const res = await apiPut(`/api/campaigns/${createdCampaignId}`, {
      status: 'active',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { campaign: { status: string } };
    expect(body.campaign.status).toBe('active');
  });

  it('returns 404 for a non-existent id', async () => {
    const res = await apiPut('/api/campaigns/00000000-0000-0000-0000-000000000000', { name: 'x' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/campaigns/:id', () => {
  it('deletes the campaign and returns ok', async () => {
    const res = await apiDelete(`/api/campaigns/${createdCampaignId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 after deletion', async () => {
    const res = await apiGet(`/api/campaigns/${createdCampaignId}`);
    expect(res.status).toBe(404);
  });
});
