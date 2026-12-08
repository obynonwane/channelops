import { eq } from 'drizzle-orm';
import { app } from '../../app.js';
import { getDb } from '../../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  announcements,
  announcementAcks,
  deliveryLog,
  channels,
  channelHealth,
  platformConnections,
  partners,
  auditLog,
} from '../../db/index.js';

export type TestOrg = {
  userId: string;
  orgId: string;
  spaceId: string;
  call: (method: string, path: string, body?: unknown) => Response | Promise<Response>;
};

/** Signs up a throwaway user (which creates its organisation and space) and returns an authenticated caller. */
export async function signUpTestOrg(label: string): Promise<TestOrg> {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `vitest-${label}-${Date.now()}@example.com`,
        password: 'Test!Password1234',
        name: label,
      }),
    }),
  );
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status}`);
  const userId = ((await res.json()) as { user: { id: string } }).user.id;
  const token = (res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, userId) });
  const orgId = appUser?.orgId ?? '';
  const spaceId = (await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
  const call: TestOrg['call'] = (method, path, body) =>
    app.fetch(
      new Request(`http://localhost${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: `better-auth.session_token=${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    );
  return { userId, orgId, spaceId, call };
}

export async function removeTestOrg({ userId, orgId }: TestOrg): Promise<void> {
  const db = getDb();
  const orgChannels = await db.query.channels.findMany({ where: eq(channels.orgId, orgId), columns: { id: true } });
  for (const ch of orgChannels) {
    await db.delete(deliveryLog).where(eq(deliveryLog.channelId, ch.id));
    await db.delete(channelHealth).where(eq(channelHealth.channelId, ch.id));
  }
  const orgAnnouncements = await db.query.announcements.findMany({
    where: eq(announcements.orgId, orgId),
    columns: { id: true },
  });
  for (const a of orgAnnouncements) await db.delete(announcementAcks).where(eq(announcementAcks.announcementId, a.id));
  await db.delete(auditLog).where(eq(auditLog.orgId, orgId));
  await db.delete(announcements).where(eq(announcements.orgId, orgId));
  await db.delete(channels).where(eq(channels.orgId, orgId));
  await db.delete(platformConnections).where(eq(platformConnections.orgId, orgId));
  await db.delete(partners).where(eq(partners.orgId, orgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
  await db.delete(spaces).where(eq(spaces.orgId, orgId));
  await db.delete(users).where(eq(users.orgId, orgId));
  await db.delete(orgs).where(eq(orgs.id, orgId));
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
}
