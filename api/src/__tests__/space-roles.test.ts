/**
 * The caller's role in each Space (so the web can show a Space Admin the controls for their own Space) and the list
 * of people a Space's managers can add. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, spaceMembers, spaces } from '../db/index.js';
import { purgeOrgAndAllData } from '../repositories/admin/org-purge.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const suffix = Date.now();
let cookie = '';
let userId = '';
let orgId = '';
let spaceId = '';
const outsiderId = randomUUID();

const get = (path: string) => app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: cookie } }));

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `vitest-roles-${suffix}@example.com`,
        password: 'Test!Password1234',
        name: 'Roles Owner',
      }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  cookie = `better-auth.session_token=${(res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? ''}`;
  const db = getDb();
  orgId = (await db.query.users.findFirst({ where: eq(users.id, userId) }))!.orgId!;
  spaceId = (await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))!.id;
  await db
    .insert(users)
    .values({ id: outsiderId, orgId, name: 'Not In Space', email: `outsider-${suffix}@example.com` });
}, 60_000);

afterAll(async () => {
  const db = getDb();
  if (orgId) await purgeOrgAndAllData(db, orgId);
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
}, 120_000);

describe('the caller’s role in a Space', () => {
  it('is returned with the Spaces the caller belongs to and in the directory, and is null for a Space they have not joined', async () => {
    const membership = await getDb().query.spaceMembers.findFirst({ where: eq(spaceMembers.userId, userId) });
    expect(membership?.role).toBeTruthy();

    const mine = (await (await get('/api/spaces')).json()) as { spaces: { id: string; myRole: string }[] };
    expect(mine.spaces.find((s) => s.id === spaceId)?.myRole).toBe(membership!.role);

    const directory = (await (await get('/api/spaces/directory')).json()) as {
      spaces: { id: string; isMember: boolean; myRole: string | null }[];
    };
    expect(directory.spaces.find((s) => s.id === spaceId)).toMatchObject({ isMember: true, myRole: membership!.role });

    await getDb().delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    const after = (await (await get('/api/spaces/directory')).json()) as {
      spaces: { id: string; myRole: string | null }[];
    };
    expect(after.spaces.find((s) => s.id === spaceId)?.myRole).toBeNull();
    await getDb().insert(spaceMembers).values({ spaceId, userId, role: membership!.role, addedBy: userId });
  });
});

describe('GET /api/spaces/:id/member-candidates', () => {
  it('lists the organisation’s people who are not in the Space yet, for the Space’s managers', async () => {
    const res = await get(`/api/spaces/${spaceId}/member-candidates`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { users: { id: string; name: string; email: string }[] };
    expect(body.users.map((u) => u.id)).toEqual([outsiderId]);
    expect(body.users[0]).toEqual({ id: outsiderId, name: 'Not In Space', email: `outsider-${suffix}@example.com` });
    expect((await get(`/api/spaces/${randomUUID()}/member-candidates`)).status).toBe(404);
  });
});
