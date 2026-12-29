import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { blockList } from '../db/index.js';
import { signUnsubscribeToken, UNSIGNED_TOKENS_VALID_UNTIL } from '../services/unsubscribe-token.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('unsub');
});
afterAll(async () => {
  await getDb().delete(blockList).where(eq(blockList.orgId, org.orgId));
  await removeTestOrg(org);
});

const post = (token: string, init: RequestInit = {}) =>
  app.fetch(new Request(`http://localhost/api/unsubscribe/${token}`, { method: 'POST', ...init }));
const blocked = (email: string) =>
  getDb()
    .select()
    .from(blockList)
    .where(eq(blockList.orgId, org.orgId))
    .then((rows) => rows.filter((r) => r.identifier === email));
const unsigned = (email: string, orgId: string) => Buffer.from(`${email}:${orgId}`).toString('base64url');

describe('POST /api/unsubscribe/:token', () => {
  it('blocks the address for the organisation the signed token names, with no auth', async () => {
    const res = await post(signUnsubscribeToken('Partner@Example.com', org.orgId));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: 'Partner@Example.com' });
    const rows = await blocked('partner@example.com');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ platform: 'email', reason: 'unsubscribe' });
  });

  it('accepts the mail client one-click form post', async () => {
    const res = await post(signUnsubscribeToken('oneclick@example.com', org.orgId), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    expect(res.status).toBe(200);
    expect(await blocked('oneclick@example.com')).toHaveLength(1);
  });

  it('is idempotent', async () => {
    const token = signUnsubscribeToken('twice@example.com', org.orgId);
    expect((await post(token)).status).toBe(200);
    expect((await post(token)).status).toBe(200);
    expect(await blocked('twice@example.com')).toHaveLength(1);
  });

  it('refuses a token whose signature does not match, and blocks nothing', async () => {
    const [payload] = signUnsubscribeToken('forged@example.com', org.orgId).split('.');
    expect((await post(`${payload}.AAAA`)).status).toBe(400);
    expect((await post(`${payload}.`)).status).toBe(400);
    expect(await blocked('forged@example.com')).toHaveLength(0);
  });

  it('refuses a signature made for another address', async () => {
    const [, sig] = signUnsubscribeToken('a@example.com', org.orgId).split('.');
    const [payload] = signUnsubscribeToken('b@example.com', org.orgId).split('.');
    expect((await post(`${payload}.${sig}`)).status).toBe(400);
    expect(await blocked('b@example.com')).toHaveLength(0);
  });

  it('refuses text that is not a token', async () => {
    expect((await post('not-a-token')).status).toBe(400);
    expect((await post('a.b.c')).status).toBe(400);
  });

  it('still reads an unsigned link sent before signing, until the cut-off day', async () => {
    expect(UNSIGNED_TOKENS_VALID_UNTIL.getTime()).toBeGreaterThan(Date.now());
    const res = await post(unsigned('legacy@example.com', org.orgId));
    expect(res.status).toBe(200);
    expect(await blocked('legacy@example.com')).toHaveLength(1);
  });

  it('refuses an unsigned link that names something other than an organisation', async () => {
    expect((await post(unsigned('x@example.com', 'not-a-uuid'))).status).toBe(400);
  });
});
