/** The welcome tour mark on GET /api/me and POST /api/me/tour. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { users } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let a: TestOrg;
let b: TestOrg;

beforeAll(async () => {
  a = await signUpTestOrg('tourA');
  b = await signUpTestOrg('tourB');
}, 60_000);

afterAll(async () => {
  await removeTestOrg(a);
  await removeTestOrg(b);
});

const me = async (org: TestOrg) => (await (await org.call('GET', '/api/me')).json()) as { tourSeen?: boolean };
const stored = async (userId: string) =>
  (await getDb().select({ at: users.tourSeenAt }).from(users).where(eq(users.id, userId)))[0]?.at;

describe('the welcome tour mark', () => {
  it('is not set for a person who has just signed up', async () => {
    expect((await me(a)).tourSeen).toBe(false);
  });

  it('is set by POST /api/me/tour, for that person only', async () => {
    const res = await a.call('POST', '/api/me/tour');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((await me(a)).tourSeen).toBe(true);
    expect((await me(b)).tourSeen).toBe(false);
    expect(await stored(b.userId)).toBeNull();
  });

  it('keeps the first time when it is posted again', async () => {
    await a.call('POST', '/api/me/tour');
    const first = await stored(a.userId);
    expect(first).toBeInstanceOf(Date);
    await a.call('POST', '/api/me/tour');
    expect((await stored(a.userId))?.getTime()).toBe(first?.getTime());
  });

  it('refuses a person who is not signed in', async () => {
    const res = await a.call('POST', '/api/me/tour', undefined, { Cookie: '' });
    expect(res.status).toBe(401);
  });
});
