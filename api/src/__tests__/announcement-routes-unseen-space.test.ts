/**
 * Every route that takes an announcement id answers an announcement in a Space the caller cannot see the same as an
 * unknown id. Requires a live DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, auditLog, spaces, spaceMembers } from '../db/index.js';
import { app, setRateLimits } from '../app.js';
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
  ['GET', '/:id/ack-escalation'],
  ['PUT', '/:id/ack-escalation', { delayHours: 1, createTicket: false, contacts: [] }],
  ['DELETE', '/:id/ack-escalation'],
  ['GET', '/:id/ack-progress'],
  ['GET', '/:id/recipients'],
  ['GET', '/:id/fields'],
  ['GET', '/:id/lang-variants'],
  ['POST', '/:id/lang-variants', { language: 'fr', source: 'x' }],
  ['POST', '/:id/lang-variants/translate', { targetLanguage: 'fr' }],
  ['DELETE', '/:id/lang-variants/:language'],
  ['POST', '/:id/ack-config', { deadlineAt: '2030-01-01T00:00:00.000Z' }],
  ['GET', '/:id/ack-config'],
  ['DELETE', '/:id/ack-config'],
  ['PATCH', '/:id/ack/:partnerId', { action: 'mark_done' }],
  ['POST', '/:id/ack-followup'],
  ['GET', '/:id/ack-export'],
];

const SAMPLE: Record<string, string> = {
  ':channelId': CHANNEL,
  ':partnerId': CHANNEL,
  ':language': 'fr',
  ':platform': 'slack',
  ':version': '1',
};
const urlOf = (path: string, id: string) =>
  `/api/announcements${path.replace(':id', id).replace(/:\w+/g, (m) => SAMPLE[m] ?? 'x')}`;

const idOf = async (res: Response) => {
  const id = ((await res.json()) as { announcement?: { id: string } }).announcement?.id;
  if (!res.ok || !id) throw new Error(`setup failed: announcement not created (${res.status})`);
  return id;
};

beforeAll(async () => {
  setRateLimits(100_000, 100_000);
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
  it('has every route of the app under /api/announcements/:id, so a new route cannot skip the check unnoticed', () => {
    const prefix = '/api/announcements';
    const declared = new Set(
      app.routes
        .filter((r) => r.method !== 'ALL' && r.path.startsWith(`${prefix}/:id`))
        .map((r) => `${r.method} ${r.path.slice(prefix.length)}`),
    );
    const listed = routes.map(([method, path]) => `${method} ${path}`);
    expect([...declared].sort()).toEqual([...new Set(listed)].sort());
  });
});
