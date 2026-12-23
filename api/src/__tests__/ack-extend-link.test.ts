/**
 * The "Need more time?" link in confirmation emails is GET /ack/extend?token=…. It must open the confirmation page with the
 * extension form showing, not read "extend" as a token. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { announcementAcks, announcements, partners } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let pendingToken = '';
let extendedToken = '';
const stamp = Date.now();

const get = (path: string) => app.fetch(new Request(`http://localhost${path}`, { redirect: 'manual' }));

beforeAll(async () => {
  org = await signUpTestOrg('ack-extend');
  const db = getDb();
  const [partner] = await db
    .insert(partners)
    .values({ orgId: org.orgId, spaceId: org.spaceId, name: 'Extend Partner' })
    .returning();
  const [announcement] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'Extend me',
      source: 'x',
      createdBy: org.userId,
      requestAck: true,
    })
    .returning();
  pendingToken = `ext-pending-${stamp}`;
  extendedToken = `ext-extended-${stamp}`;
  const [other] = await db
    .insert(partners)
    .values({ orgId: org.orgId, spaceId: org.spaceId, name: 'Extend Partner Two' })
    .returning();
  await db.insert(announcementAcks).values([
    { announcementId: announcement!.id, partnerId: partner!.id, ackToken: pendingToken },
    { announcementId: announcement!.id, partnerId: other!.id, ackToken: extendedToken, status: 'extended' },
  ]);
});

afterAll(async () => {
  await removeTestOrg(org);
});

describe('GET /ack/extend', () => {
  it('sends the person to the confirmation page for that token with the extension form open', async () => {
    const res = await get(`/ack/extend?token=${pendingToken}`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`/ack/${pendingToken}?extend=1`);
    const page = await get(`/ack/${pendingToken}?extend=1`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('showExtend();');
    expect(html).toContain('Confirm');
  });

  it('opens the plain page, with the form closed, when no extension was asked for', async () => {
    const html = await (await get(`/ack/${pendingToken}`)).text();
    expect(html).not.toContain('showExtend();');
  });

  it('does not reopen the form for a token that already asked for more time', async () => {
    const html = await (await get(`/ack/${extendedToken}?extend=1`)).text();
    expect(html).not.toContain('showExtend();');
  });

  it('says the link was not found when the token is missing, and does not treat "extend" as a token', async () => {
    const res = await get('/ack/extend');
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('Link not found');
  });

  it('keeps an unknown token a 404 page', async () => {
    const res = await get('/ack/does-not-exist-token');
    expect(res.status).toBe(404);
  });
});
