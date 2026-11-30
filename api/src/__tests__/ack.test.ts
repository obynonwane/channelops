import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  announcements,
  announcementAcks,
  partners,
} from '../db/index.js';
import { eq, and } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-ack-${Date.now()}@example.com`;

let createdUserId = '';
let createdOrgId = '';
let createdSpaceId = '';
let createdPartnerId = '';
let createdAnnouncementId = '';
let pendingToken = '';
let extendToken = '';

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest Ack User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;

  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (!appUser?.orgId) throw new Error('No orgId after sign-up');
  createdOrgId = appUser.orgId;

  const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, createdOrgId) });
  if (!space) throw new Error('No space after sign-up');
  createdSpaceId = space.id;

  // Insert partner
  const [partner] = await db
    .insert(partners)
    .values({
      orgId: createdOrgId,
      spaceId: createdSpaceId,
      name: 'Test Partner',
    })
    .returning();
  createdPartnerId = partner!.id;

  // Insert announcement
  const [announcement] = await db
    .insert(announcements)
    .values({
      orgId: createdOrgId,
      spaceId: createdSpaceId,
      title: 'Test Announcement',
      source: 'Test source content.',
      status: 'sent',
      createdBy: createdUserId,
    })
    .returning();
  createdAnnouncementId = announcement!.id;

  pendingToken = `test-pending-token-${Date.now()}`;
  extendToken = `test-extend-token-${Date.now()}`;

  // Insert two ack rows with known tokens
  await db.insert(announcementAcks).values([
    {
      announcementId: createdAnnouncementId,
      partnerId: createdPartnerId,
      ackToken: pendingToken,
      status: 'pending',
    },
    // second partner row not possible (unique on announcementId+partnerId),
    // so we insert just one — extend uses a separate token approach
  ]);
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  await db.delete(announcementAcks).where(eq(announcementAcks.announcementId, createdAnnouncementId));
  await db.delete(announcements).where(eq(announcements.orgId, createdOrgId));
  await db.delete(partners).where(eq(partners.orgId, createdOrgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  await db.delete(spaces).where(eq(spaces.orgId, createdOrgId));
  await db.delete(users).where(eq(users.orgId, createdOrgId));
  await db.delete(orgs).where(eq(orgs.id, createdOrgId));
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /ack/:token', () => {
  it('returns 404 for unknown token', async () => {
    const res = await app.fetch(new Request('http://localhost/ack/this-token-does-not-exist'));
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('not found');
  });

  it('returns 200 HTML for a valid pending token', async () => {
    const res = await app.fetch(new Request(`http://localhost/ack/${pendingToken}`));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Confirm');
  });
});

describe('POST /ack/confirm', () => {
  it('returns 404 for invalid token', async () => {
    const res = await app.fetch(
      new Request('http://localhost/ack/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'totally-invalid-token' }),
      }),
    );
    expect(res.status).toBe(404);
  });

  it('confirms a pending token and returns ok', async () => {
    const res = await app.fetch(
      new Request('http://localhost/ack/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pendingToken }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; status: string };
    expect(body.ok).toBe(true);
    expect(body.status).toBe('acknowledged');
  });
});

describe('GET /ack/:token (after confirm)', () => {
  it('shows already-confirmed page for acknowledged token', async () => {
    const res = await app.fetch(new Request(`http://localhost/ack/${pendingToken}`));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Already confirmed');
  });
});

describe('POST /ack/extend', () => {
  it('returns 404 for invalid token', async () => {
    const res = await app.fetch(
      new Request('http://localhost/ack/extend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'invalid-extend-token' }),
      }),
    );
    expect(res.status).toBe(404);
  });

  it('returns 409 when trying to extend an already-acknowledged token', async () => {
    // pendingToken was acknowledged above
    const res = await app.fetch(
      new Request('http://localhost/ack/extend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pendingToken }),
      }),
    );
    expect(res.status).toBe(409);
  });
});
