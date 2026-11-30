/**
 * Tests that approve/reject routes send emails to the announcement submitter.
 *
 * Uses vi.mock to intercept sendEmail — no live email provider required.
 * Requires a live DATABASE_URL (creates throwaway user/org/space in beforeAll).
 *
 * Strategy: sign up a single user (the approver / org owner), then directly
 * insert a "submitter" user record into the same org so we avoid the
 * one_owner_per_org exclusion constraint that blocks sign-up-based multi-user setup.
 */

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
  variants,
  auditLog,
} from '../db/index.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';

const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn().mockResolvedValue('msg-id') }));

vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const APPROVER_EMAIL = `vitest-approver-${Date.now()}@example.com`;
const SUBMITTER_EMAIL = `vitest-submitter-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let approverCookie = '';
let approverUserId = '';
let submitterUserId = '';
let orgId = '';
let spaceId = '';

async function apiPost(path: string, body: unknown, cookie: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    }),
  );
}

beforeAll(async () => {
  // Sign up the approver (org owner)
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: APPROVER_EMAIL, password: PASSWORD, name: 'Approver User' }),
    }),
  );
  expect(signUpRes.status, 'approver sign-up').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  approverUserId = signUpBody.user.id;
  approverCookie = `better-auth.session_token=${(signUpRes.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? ''}`;

  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, approverUserId) });
  orgId = appUser?.orgId ?? '';
  const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) });
  spaceId = space?.id ?? '';

  // Enable approval mode on the space
  await db.update(spaces).set({ approvalMode: true }).where(eq(spaces.id, spaceId));

  // Insert a submitter user directly into the same org (no BA session needed — we only
  // need their user ID in announcement.createdBy and their email for the notification).
  submitterUserId = randomUUID();
  await db.insert(users).values({
    id: submitterUserId,
    orgId,
    name: 'Submitter User',
    email: SUBMITTER_EMAIL,
  });
  await db
    .insert(spaceMembers)
    .values({ spaceId, userId: submitterUserId, role: 'space_operator', addedBy: approverUserId })
    .onConflictDoNothing();
}, 30_000);

afterAll(async () => {
  const db = getDb();
  if (orgId) {
    await db
      .delete(auditLog)
      .where(eq(auditLog.orgId, orgId))
      .catch(() => {});
    await db.delete(announcements).where(eq(announcements.orgId, orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.spaceId, spaceId));
    await db.delete(spaces).where(eq(spaces.orgId, orgId));
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(orgs).where(eq(orgs.id, orgId));
  }
  await db
    .delete(baSession)
    .where(eq(baSession.userId, approverUserId))
    .catch(() => {});
  await db
    .delete(baUser)
    .where(eq(baUser.id, approverUserId))
    .catch(() => {});
});

/** Insert an announcement directly in pending_approval status created by the submitter. */
async function insertPendingAnnouncement(title: string): Promise<string> {
  const db = getDb();
  const [ann] = await db
    .insert(announcements)
    .values({
      orgId,
      spaceId,
      title,
      source: 'Hello partners',
      status: 'pending_approval',
      createdBy: submitterUserId,
    })
    .returning({ id: announcements.id });
  if (!ann) throw new Error('Insert failed');

  // Insert a stub variant so quorum check can proceed
  await db.insert(variants).values({
    announcementId: ann.id,
    platform: 'email',
    payload: JSON.stringify({ subject: title, html: 'Hello', text: 'Hello' }),
  });
  return ann.id;
}

describe('announcement approval emails', () => {
  it('sends approval email to submitter when approved by a different user', async () => {
    mockSendEmail.mockClear();
    const annId = await insertPendingAnnouncement('Test Approval Ann');

    const res = await apiPost(`/api/announcements/${annId}/approve`, {}, approverCookie);
    expect(res.status).toBe(200);

    // Give the fire-and-forget email time to settle
    await new Promise((r) => setTimeout(r, 300));

    const emailCalls = mockSendEmail.mock.calls.map((c) => c[0] as { to: string; subject: string; html: string });
    const approvalEmails = emailCalls.filter((c) => c.to === SUBMITTER_EMAIL);
    expect(approvalEmails.length).toBeGreaterThanOrEqual(1);
    expect(approvalEmails[0]?.subject).toContain('approved');
    expect(approvalEmails[0]?.html).toContain('approved');
  }, 30_000);

  it('sends rejection email to submitter with note when rejected', async () => {
    mockSendEmail.mockClear();
    const annId = await insertPendingAnnouncement('Test Reject Ann');

    const res = await apiPost(
      `/api/announcements/${annId}/reject`,
      { note: 'Please revise the opening paragraph.' },
      approverCookie,
    );
    expect(res.status).toBe(200);

    await new Promise((r) => setTimeout(r, 300));

    const emailCalls = mockSendEmail.mock.calls.map((c) => c[0] as { to: string; subject: string; html: string });
    const rejectionEmails = emailCalls.filter((c) => c.to === SUBMITTER_EMAIL);
    expect(rejectionEmails.length).toBeGreaterThanOrEqual(1);
    expect(rejectionEmails[0]?.html).toContain('Please revise the opening paragraph.');
  }, 30_000);

  it('does not email the approver when they also submitted the announcement', async () => {
    mockSendEmail.mockClear();
    const db = getDb();

    // Insert announcement created by the approver themselves
    const [ann] = await db
      .insert(announcements)
      .values({
        orgId,
        spaceId,
        title: 'Self Ann',
        source: 'Hello',
        status: 'pending_approval',
        createdBy: approverUserId,
      })
      .returning({ id: announcements.id });
    await db.insert(variants).values({ announcementId: ann!.id, platform: 'email', payload: '{}' });

    await apiPost(`/api/announcements/${ann!.id}/approve`, {}, approverCookie);
    await new Promise((r) => setTimeout(r, 300));

    const emailCalls = mockSendEmail.mock.calls.map((c) => c[0] as { to: string });
    const selfEmails = emailCalls.filter((c) => c.to === APPROVER_EMAIL);
    expect(selfEmails.length).toBe(0);
  }, 30_000);
});
