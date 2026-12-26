/**
 * Every route that takes an announcement id answers an announcement in a Space the caller cannot see the same as an
 * unknown id. Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog, spaces, spaceMembers } from '../db/index.js';
import { announcementsRoute } from '../routes/announcements.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

let owner: TestOrg;
let operator: TestMember;
let hiddenDraft: string;
let hiddenSent: string;

const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const CHANNEL = '00000000-0000-4000-8000-000000000001';

/** Routes that take an announcement id: [method, path as the router declares it, body]. */
const routes: Array<[string, string, unknown?]> = [
  ['GET', '/:id'],
  ['PATCH', '/:id', { title: 'x' }],
  ['DELETE', '/:id'],
  ['POST', '/:id/format'],
  ['POST', '/:id/improve', { instruction: 'shorter' }],
  ['PUT', '/:id/variants/:platform', { text: 'x' }],
  ['POST', '/:id/test'],
  ['POST', '/:id/submit', {}],
  ['POST', '/:id/approve'],
  ['POST', '/:id/reject', { note: 'no' }],
  ['GET', '/:id/votes'],
  ['POST', '/:id/cancel'],
  ['POST', '/:id/unschedule'],
  ['GET', '/:id/delivery'],
  ['POST', '/:id/deliveries/:channelId/retry'],
  ['GET', '/:id/variants'],
  ['GET', '/:id/link-stats'],
  ['GET', '/:id/versions'],
  ['POST', '/:id/versions', { source: 'x' }],
  ['POST', '/:id/versions/:version/restore'],
  ['POST', '/:id/correct', { correctedSource: 'x' }],
  ['GET', '/:id/acks'],
  ['POST', '/:id/acks/remind'],
  ['POST', '/:id/retry-sms-failed'],
];

const SAMPLE: Record<string, string> = { ':channelId': CHANNEL, ':platform': 'slack', ':version': '1' };
const urlOf = (path: string, id: string) =>
  `/api/announcements${path.replace(':id', id).replace(/:\w+/g, (m) => SAMPLE[m] ?? 'x')}`;

const idOf = async (res: Response) => {
  const id = ((await res.json()) as { announcement?: { id: string } }).announcement?.id;
  if (!res.ok || !id) throw new Error(`setup failed: announcement not created (${res.status})`);
  return id;
};

beforeAll(async () => {
  owner = await signUpTestOrg('routes-unseen');
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  const spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  operator = await addTestMember(owner, 'routes-unseen-op', 'space_operator');
  const create = (title: string) => owner.call('POST', '/api/announcements', { spaceId: spaceB, title, source: 'x' });
  hiddenDraft = await idOf(await create('Draft in B'));
  hiddenSent = await idOf(await create('Sent in B'));
  await getDb().update(announcements).set({ status: 'sent' }).where(eq(announcements.id, hiddenSent));
});

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.orgId, owner.orgId));
  await getDb().delete(announcements).where(eq(announcements.orgId, owner.orgId));
  await operator.remove();
  await removeTestOrg(owner);
});

describe('announcement routes and a Space the caller cannot see', () => {
  for (const [method, path, body] of routes) {
    it(`${method} ${path} answers it the same as an unknown id`, async () => {
      const call = (id: string) => operator.call(method, urlOf(path, id), body);
      const unknown = await call(UNKNOWN);
      expect(unknown.status).toBe(404);
      const unknownBody = await unknown.json();
      for (const id of [hiddenDraft, hiddenSent]) {
        const hidden = await call(id);
        expect(hidden.status).toBe(404);
        expect(await hidden.json()).toEqual(unknownBody);
      }
    });
  }
});

describe('the list of announcement routes in this test', () => {
  it('has every route of the router that takes an announcement id, so a new route cannot skip the check unnoticed', () => {
    const declared = new Set(
      announcementsRoute.routes
        .filter((r) => r.method !== 'ALL' && r.path.includes(':id'))
        .map((r) => `${r.method} ${r.path}`),
    );
    const listed = routes.map(([method, path]) => `${method} ${path}`);
    expect([...declared].sort()).toEqual([...new Set(listed)].sort());
  });
});
